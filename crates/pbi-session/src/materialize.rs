//! Materialising loaded rows into a PBIP project (Save As / `convert.pbip`).
//!
//! A PBIP project carries the model and its M queries, not imported data:
//! there is no embedded VertiPaq storage and no `.pbi/cache.abf` in the new
//! folder. Converting a PBIX (or a PBIP whose rows came from its local
//! cache) by writing the model alone therefore emptied every table whose
//! query cannot run here — the classic `Csv.Document(File.Contents(…))`
//! partition of a PBIX — and, because Save As moves the editor document to
//! the new project, the next reload/refresh destroyed the data the user
//! was looking at.
//!
//! So a document written as a new PBIP project first has the loaded rows
//! of every regular table whose data would not come back on reload stored
//! in the project itself, as a static "Enter data" partition
//! ([`pbi_core::enter_data`]): tables whose query reads something this
//! engine cannot (a data-access connector such as `File.Contents`, a
//! custom connector, `AzureStorage.Blobs` with no blob map configured
//! in this session, a broken query), and tables whose rows came from
//! embedded/cache/manual data rather than from the query as written.
//! Tables whose query is self-contained (an Enter-data table, inline M)
//! keep their query untouched, as do calculated tables and calculation
//! groups (recomputed from the materialised bases) and remote tables
//! (their data lives in the bound model by design).
//!
//! When the rows cannot be stored — the table was never loaded while its
//! only copy sits in the source's embedded data or cache, it is larger
//! than a static query may hold, or a column type cannot ride in one —
//! the conversion is refused before anything is written or the editor
//! document is moved, naming the table and the remedy. Never a project
//! that reloads empty in place of a document that had data.

use std::collections::{HashMap, HashSet};

use arrow::record_batch::RecordBatch;
use indexmap::IndexMap;
use pbi_core::enter_data::{EnterData, EnterDataColumn, EnterDataType};
use pbi_engine::Value as EngineValue;
use pbi_model::names::name_key;
use pbi_model::{
    Column, ColumnKind, DataType, Document, Partition, PartitionMode, PartitionSource, Table,
    TableKind, names_eq,
};

use crate::error::SessionError;
use crate::options::{RefreshOptions, RefreshSource};
use crate::refresh::mquery::{m_environment, shared_queries};
use crate::report::RefreshKind;
use crate::session::Session;

/// Where a document's loaded rows live, for the materialisation decision.
#[derive(Debug)]
pub(crate) struct DataOrigin {
    /// Embedded VertiPaq data (PBIX/ABF) backs the document.
    pub embedded: bool,
    /// A PBIP local data cache (`.pbi/cache.abf`) backs the document.
    pub cache: bool,
    /// A blob map / custom resolver is configured, so an
    /// `AzureStorage.Blobs` query refreshes in this session (and the
    /// saved-as document keeps the same resolver): such a query is the
    /// table's real source and is preserved, not frozen into a static
    /// snapshot. Without one it cannot run here and rows materialise.
    pub blob_map: bool,
}

/// A regular table whose source query cannot run in this session, so
/// its rows only exist when something else carries them (embedded
/// PBIX data, a PBIP `.pbi/cache.abf`, a manual load). An old PBIP
/// saved before loaded rows were stored in the project is exactly
/// this shape behind a `File.Contents` partition: with a cache the
/// rows load and can be migrated into the project, without one the
/// table opens with 0 rows and the UI must say so plainly instead of
/// auto-refreshing into a cryptic connector error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnrunnableTable {
    /// The table name.
    pub name: String,
    /// Why the query cannot run here (the first blocking diagnostic).
    pub reason: String,
}

impl Session {
    /// The regular tables whose source query cannot run in this
    /// session (see [`UnrunnableTable`]), in model order. A blob map
    /// makes `AzureStorage.Blobs` runnable, as in a refresh.
    #[must_use]
    pub fn unrunnable_tables(&self) -> Vec<UnrunnableTable> {
        let document = self.document();
        let Some(model) = &document.model else {
            return Vec::new();
        };
        let shared = shared_queries(model);
        let env = m_environment(model);
        model
            .tables
            .iter()
            .filter(|table| {
                table.kind() == TableKind::Regular
                    && table
                        .columns
                        .iter()
                        .any(|c| matches!(c.kind, ColumnKind::Data { .. }))
            })
            .filter_map(|table| {
                table_external_reason(table, &shared, &env, self.has_blob_map()).map(|reason| {
                    UnrunnableTable {
                        name: table.name.clone(),
                        reason,
                    }
                })
            })
            .collect()
    }

    /// The loaded rows of `table` as Enter-data content (its data columns
    /// under their source names and types, every loaded row), from the
    /// unrestricted engine. `None` when the table is not loaded or its
    /// rows cannot ride in a static query. Callers exposing this to a
    /// user under "View as" must refuse first: these are all the rows,
    /// not the role-filtered ones.
    #[must_use]
    pub fn materialized_enter_data(&self, table: &Table) -> Option<EnterData> {
        let snapshot = self.unrestricted_snapshot();
        let data = snapshot.table(&table.name).ok()?;
        if !data.is_loaded() {
            return None;
        }
        enter_data_from_batch(table, data.batch()).ok()
    }

    /// `current` ready to write as a new PBIP project: the loaded rows
    /// that would not reload from the project are materialised into
    /// static partitions (see the module docs), and the names of the
    /// tables so stored are returned with it. The session's own document
    /// is not touched; the caller decides whether the materialised
    /// document replaces it (Save As) or is a separate copy
    /// (`convert.pbip`).
    ///
    /// # Errors
    /// [`SessionError::Open`] with [`pbi_core::CoreError::Save`] when a
    /// table's rows would be lost and cannot be stored: nothing has been
    /// written and the editor document is unchanged.
    pub(crate) fn document_for_pbip(
        &self,
        current: &Document,
    ) -> Result<(Document, Vec<String>), SessionError> {
        let origin = DataOrigin {
            embedded: self.is_pbix(),
            cache: self.cache_info().is_some(),
            blob_map: self.has_blob_map(),
        };
        materialize_document(
            current,
            &self.unrestricted_snapshot(),
            &self.refresh_kinds(),
            &origin,
        )
    }

    /// Loads the embedded/cache rows a PBIP conversion would need but
    /// that were never refreshed into the session, so Save As /
    /// `convert.pbip` from an unrefreshed PBIX stores its data instead
    /// of refusing. A no-op when nothing is at risk (query-sourced
    /// documents keep their queries untouched).
    ///
    /// # Errors
    /// As [`refresh`](Self::refresh); a table that still cannot load is
    /// then refused by [`document_for_pbip`](Self::document_for_pbip)
    /// before anything is written.
    pub async fn ensure_loaded_for_pbip(&self) -> Result<(), SessionError> {
        let origin = DataOrigin {
            embedded: self.is_pbix(),
            cache: self.cache_info().is_some(),
            blob_map: self.has_blob_map(),
        };
        if !origin.embedded && !origin.cache {
            return Ok(());
        }
        let document = self.document();
        let Some(model) = &document.model else {
            return Ok(());
        };
        let shared = shared_queries(model);
        let env = m_environment(model);
        let snapshot = self.unrestricted_snapshot();
        let at_risk = model.tables.iter().any(|table| {
            table.kind() == TableKind::Regular
                && table
                    .columns
                    .iter()
                    .any(|c| matches!(c.kind, ColumnKind::Data { .. }))
                && !snapshot.table(&table.name).is_ok_and(|d| d.is_loaded())
                && !single_m_query(table).is_some_and(|q| EnterData::parse(q).is_some())
                && ((origin.embedded && !table.partitions.is_empty())
                    || (origin.cache
                        && table_external_reason(table, &shared, &env, origin.blob_map).is_some()))
        });
        if at_risk {
            self.refresh(RefreshOptions::all().with_source(RefreshSource::Auto))
                .await?;
        }
        Ok(())
    }

    /// [`edited_opened`](Self::edited_opened) with the loaded rows that
    /// would not reload materialised into the model, for writing a PBIP
    /// copy (`convert.pbip`); the open document keeps its source and its
    /// queries. Returns the materialised table names with it.
    ///
    /// # Errors
    /// As [`edited_opened`](Self::edited_opened), plus the refusal of
    /// [`document_for_pbip`](Self::document_for_pbip) when rows would be
    /// lost: no copy is written.
    pub fn edited_opened_for_pbip(
        &self,
    ) -> Result<(pbi_core::OpenedDocument, Vec<String>), SessionError> {
        let (document, materialized) = self.document_for_pbip(&self.document())?;
        let baseline = self.saved_opened();
        let opened = pbi_core::edited_document(&baseline, &document)?;
        Ok((opened, materialized))
    }
}

/// The materialisation itself, over one engine snapshot.
pub(crate) fn materialize_document(
    current: &Document,
    snapshot: &pbi_engine::EngineSnapshot,
    kinds: &HashMap<String, RefreshKind>,
    origin: &DataOrigin,
) -> Result<(Document, Vec<String>), SessionError> {
    let Some(model) = &current.model else {
        return Ok((current.clone(), Vec::new()));
    };
    let shared = shared_queries(model);
    let env = m_environment(model);
    let mut document = current.clone();
    let mut materialized: Vec<String> = Vec::new();
    // Decide every table before changing any partition, so a refusal
    // leaves the document exactly as it was.
    let mut replacements: Vec<(usize, String)> = Vec::new();
    for (index, table) in model.tables.iter().enumerate() {
        if table.kind() != TableKind::Regular {
            continue;
        }
        if !table
            .columns
            .iter()
            .any(|c| matches!(c.kind, ColumnKind::Data { .. }))
        {
            // A measure-only table: no loaded values to lose.
            continue;
        }
        let enter_data = single_m_query(table).is_some_and(|q| EnterData::parse(q).is_some());
        let external = table_external_reason(table, &shared, &env, origin.blob_map);
        let data = snapshot.table(&table.name).ok();
        let loaded = data.is_some_and(|d| d.is_loaded());
        if !loaded {
            // Rows that exist only in the source's embedded data or
            // cache, behind a query a reload cannot run (or, for
            // embedded data, behind any query that is not already the
            // rows themselves), would vanish from the project. Refuse
            // and let the user load them first; a project whose queries
            // are its only data source converts as it always did.
            let at_risk = !enter_data
                && ((origin.embedded && !table.partitions.is_empty())
                    || (origin.cache && external.is_some()));
            if at_risk {
                return Err(refuse(format!(
                    "table '{}' has not been loaded, and its data {} would not be carried into a PBIP project{}; refresh or load the table first, then save as a project again — nothing was written and the document is unchanged",
                    table.name,
                    if origin.embedded {
                        "in the embedded storage"
                    } else {
                        "in the local data cache"
                    },
                    external
                        .as_deref()
                        .map(|why| format!(" ({why})"))
                        .unwrap_or_default(),
                )));
            }
            continue;
        }
        let kind = kinds.get(&name_key(&table.name)).copied();
        let from_elsewhere = matches!(
            kind,
            Some(RefreshKind::Pbix | RefreshKind::Cache | RefreshKind::Manual)
        );
        if enter_data && external.is_none() && !matches!(kind, Some(RefreshKind::Manual)) {
            // The rows are the query; they reload as they are. (A manual
            // load over an Enter-data table is the exception: the loaded
            // rows are no longer the query's.)
            continue;
        }
        if external.is_none() && !from_elsewhere {
            // A self-contained query the rows were refreshed from:
            // reloading the project reproduces them.
            continue;
        }
        let Some(data) = data else { continue };
        let content = enter_data_from_batch(table, data.batch()).map_err(|why| {
            refuse(format!(
                "the loaded rows of table '{}' cannot be stored in a PBIP project ({why}), and its source query would not reload them{}; the conversion was stopped before anything was written and the document is unchanged — keep this document in its current format, or reduce the table and save as a project again",
                table.name,
                external
                    .as_deref()
                    .map(|why| format!(" ({why})"))
                    .unwrap_or_default(),
            ))
        })?;
        let expression = content.to_m().map_err(|e| {
            refuse(format!(
                "the loaded rows of table '{}' cannot be stored in a PBIP project ({e}); nothing was written and the document is unchanged",
                table.name
            ))
        })?;
        replacements.push((index, expression));
        materialized.push(table.name.clone());
    }
    if let Some(model) = &mut document.model {
        for (index, expression) in replacements {
            let Some(table) = model.tables.get_mut(index) else {
                continue;
            };
            // One static partition in place of the source partition(s),
            // keeping the first partition's identity and annotations.
            let mut partition = table
                .partitions
                .first()
                .cloned()
                .unwrap_or_else(|| Partition {
                    name: table.name.clone(),
                    ..Partition::default()
                });
            partition.mode = PartitionMode::Import;
            partition.source = PartitionSource::M { expression };
            table.partitions = vec![partition];
        }
    }
    Ok((document, materialized))
}

fn refuse(message: String) -> SessionError {
    SessionError::Open(pbi_core::CoreError::Save(message))
}

/// The query of a table loaded by exactly one M partition.
fn single_m_query(table: &Table) -> Option<&str> {
    match table.partitions.as_slice() {
        [p] => match &p.source {
            PartitionSource::M { expression } => Some(expression),
            _ => None,
        },
        _ => None,
    }
}

/// Why `table`'s data would not reload from a PBIP project in this
/// engine, if it would not: a partition that is not an import M query, or
/// an M query (through the shared queries it references) that names
/// something the engine cannot evaluate.
fn table_external_reason(
    table: &Table,
    shared: &IndexMap<String, String>,
    env: &pbi_m::service::Environment,
    blob_map: bool,
) -> Option<String> {
    if table.partitions.is_empty() {
        return Some("the table has no partition query to reload from".to_owned());
    }
    for partition in &table.partitions {
        match &partition.source {
            PartitionSource::M { expression } => {
                if !matches!(
                    partition.mode,
                    PartitionMode::Import | PartitionMode::Default | PartitionMode::Dual
                ) {
                    return Some(format!(
                        "partition '{}' is not an import partition",
                        partition.name
                    ));
                }
                if let Some(why) = query_external_reason(expression, shared, env, blob_map) {
                    return Some(why);
                }
            }
            PartitionSource::Calculated { .. } => {}
            PartitionSource::Entity { .. } => {
                return Some("the table is bound to a remote model".to_owned());
            }
            PartitionSource::Query { .. } => {
                return Some("the table loads through a native query".to_owned());
            }
            PartitionSource::Unknown { kind, .. } => {
                return Some(format!("the table's partition source is '{kind}'"));
            }
        }
    }
    None
}

/// Why the M `expression` cannot be evaluated on reload, if it cannot:
/// the first diagnostic that stops a refresh, or a reference to
/// `AzureStorage.Blobs` (served only through a blob map a reloaded
/// project does not carry), following references to shared queries and
/// other tables' queries.
fn query_external_reason(
    expression: &str,
    shared: &IndexMap<String, String>,
    env: &pbi_m::service::Environment,
    blob_map: bool,
) -> Option<String> {
    fn visit(
        expression: &str,
        shared: &IndexMap<String, String>,
        env: &pbi_m::service::Environment,
        blob_map: bool,
        seen: &mut HashSet<String>,
        stack: &mut Vec<(String, bool)>,
    ) -> Option<String> {
        // Every diagnostic code means the query cannot refresh here.
        if let Some(diagnostic) = pbi_m::service::diagnostics(expression, env)
            .into_iter()
            .next()
        {
            return Some(diagnostic.message);
        }
        let parsed = pbi_m::parse_expression(expression).ok()?;
        let found = pbi_m::free_names(&parsed);
        // A section access names a member of a section document; a
        // partition query has no sections, so it can only fail. The
        // diagnostics above never report it (it is not a free name).
        if let Some((section, member)) = found.section_members.first() {
            return Some(format!(
                "the query reads '{}!{}', and no section '{}' is defined in this model",
                section.text, member.text, section.text
            ));
        }
        for name in found.free {
            if name.text == "AzureStorage.Blobs" && !blob_map {
                return Some(
                    "the query reads AzureStorage.Blobs, which a reloaded project has no blob map for"
                        .to_owned(),
                );
            }
            let Some((key, query)) = shared.iter().find(|(key, _)| names_eq(key, &name.text))
            else {
                continue;
            };
            // A reference back to a query already being followed is a
            // cycle (`A = B`, `B = A`, a table reading itself): the
            // refresh fails on it, so it is unrunnable, not silently
            // runnable as the old visited-set made it. A cycle through
            // a function query is recursion, which can terminate.
            if let Some(at) = stack.iter().position(|(k, _)| names_eq(k, key)) {
                if stack[at..].iter().any(|(_, is_function)| *is_function) {
                    continue;
                }
                return Some(format!(
                    "the query references '{key}' in a cycle, which cannot be evaluated"
                ));
            }
            if !seen.insert(name_key(key)) {
                continue;
            }
            let is_function = pbi_m::parse_expression(query).is_ok_and(|e| {
                matches!(
                    e.unparenthesized().kind,
                    pbi_m::ast::ExprKind::Function { .. } | pbi_m::ast::ExprKind::Each(_)
                )
            });
            stack.push((key.clone(), is_function));
            let why = visit(query, shared, env, blob_map, seen, stack);
            stack.pop();
            if why.is_some() {
                return why;
            }
        }
        None
    }
    visit(
        expression,
        shared,
        env,
        blob_map,
        &mut HashSet::new(),
        &mut Vec::new(),
    )
}

/// The Enter-data type a model column materialises as, or `None` for a
/// column whose values cannot ride in a static query (binary/variant).
fn materialized_type(column: &Column) -> Option<EnterDataType> {
    Some(match column.data_type {
        DataType::String | DataType::Automatic => EnterDataType::Text,
        DataType::Int64 => EnterDataType::WholeNumber,
        DataType::Double => {
            if column
                .format_string
                .as_deref()
                .is_some_and(|f| f.contains('%'))
            {
                EnterDataType::Percentage
            } else {
                EnterDataType::DecimalNumber
            }
        }
        DataType::Decimal => EnterDataType::FixedDecimalNumber,
        DataType::Boolean => EnterDataType::TrueFalse,
        DataType::DateTime => {
            match pbi_model::props::find_annotation(
                &column.annotations,
                "UnderlyingDateTimeDataType",
            ) {
                Some(v) if v.eq_ignore_ascii_case("date") => EnterDataType::Date,
                Some(v) if v.eq_ignore_ascii_case("time") => EnterDataType::Time,
                _ => EnterDataType::DateTime,
            }
        }
        DataType::Binary | DataType::Variant | DataType::Unknown(_) => return None,
    })
}

/// One loaded cell as Enter-data text of type `ty`: `Some(None)` is a
/// blank, `None` a value a static query cannot hold (non-finite number).
fn materialized_cell(value: &EngineValue, ty: EnterDataType) -> Option<Option<String>> {
    Some(match value {
        EngineValue::Blank => None,
        EngineValue::Boolean(b) => Some(if *b { "TRUE" } else { "FALSE" }.to_owned()),
        EngineValue::Integer(i) => Some(i.to_string()),
        EngineValue::Double(d) => {
            if !d.is_finite() {
                return None;
            }
            if ty == EnterDataType::Percentage {
                // 0.29 * 100 spells 28.999999999999996%: the value
                // written back must be the value loaded.
                let pct = format!("{:.10}", d * 100.0);
                let pct = pct.trim_end_matches('0').trim_end_matches('.');
                Some(format!("{pct}%"))
            } else {
                Some(d.to_string())
            }
        }
        EngineValue::Decimal(_) => Some(value.to_string()),
        EngineValue::String(text) => Some(text.to_string()),
        EngineValue::DateTime(_) => {
            let text = value.to_string();
            Some(match ty {
                EnterDataType::Date => text.split(' ').next().unwrap_or_default().to_owned(),
                EnterDataType::Time => text
                    .split_once(' ')
                    .map_or_else(|| text.clone(), |(_, t)| t.to_owned()),
                _ => text,
            })
        }
    })
}

/// The loaded rows in `batch` as Enter-data content: the table's data
/// columns (source names and types) and every row. The error says why
/// the rows cannot ride in a static query.
fn enter_data_from_batch(table: &Table, batch: &RecordBatch) -> Result<EnterData, String> {
    let mut columns: Vec<EnterDataColumn> = Vec::new();
    let mut model_columns: Vec<&Column> = Vec::new();
    for column in &table.columns {
        let ColumnKind::Data { source_column } = &column.kind else {
            continue;
        };
        let name = if source_column.trim().is_empty() {
            column.name.clone()
        } else {
            source_column.clone()
        };
        if columns.iter().any(|c| names_eq(&c.name, &name)) {
            return Err(format!("two data columns share the source name '{name}'"));
        }
        let data_type = materialized_type(column).ok_or_else(|| {
            format!(
                "column '{}' has type {}, which a static table cannot hold",
                column.name,
                column.data_type.as_str()
            )
        })?;
        columns.push(EnterDataColumn { name, data_type });
        model_columns.push(column);
    }
    if columns.is_empty() {
        return Err("the table has no data columns".to_owned());
    }
    if batch.num_rows().saturating_mul(columns.len()) > pbi_core::enter_data::MAX_CELLS {
        return Err(format!(
            "the table has {} rows × {} columns, more than the {} cells a static table may hold",
            batch.num_rows(),
            columns.len(),
            pbi_core::enter_data::MAX_CELLS
        ));
    }
    let mut by_column: Vec<Vec<Option<String>>> = Vec::with_capacity(columns.len());
    for (column, model) in columns.iter().zip(&model_columns) {
        let index = batch
            .schema()
            .fields()
            .iter()
            .position(|f| f.name() == &model.name)
            .or_else(|| {
                batch
                    .schema()
                    .fields()
                    .iter()
                    .position(|f| names_eq(f.name(), &model.name))
            })
            .ok_or_else(|| format!("column '{}' is not in the loaded data", model.name))?;
        let values = pbi_engine::value::values_from_array(batch.column(index))
            .map_err(|e| format!("column '{}' cannot be read back: {e}", model.name))?;
        let mut cells = Vec::with_capacity(values.len());
        for value in &values {
            cells.push(materialized_cell(value, column.data_type).ok_or_else(|| {
                format!(
                    "column '{}' holds a value a static table cannot hold",
                    model.name
                )
            })?);
        }
        by_column.push(cells);
    }
    let rows = (0..batch.num_rows())
        .map(|r| {
            by_column
                .iter()
                .map(|cells| cells.get(r).cloned().unwrap_or_default())
                .collect()
        })
        .collect();
    let content = EnterData { columns, rows };
    content.validate().map_err(|e| e.to_string())?;
    Ok(content)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reason(expression: &str, shared: &[(&str, &str)], blob_map: bool) -> Option<String> {
        let shared: IndexMap<String, String> = shared
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect();
        let env = pbi_m::service::Environment::with_names(shared.keys().cloned());
        query_external_reason(expression, &shared, &env, blob_map)
    }

    #[test]
    fn runnable_queries_are_not_accused() {
        // Stored rows / inline M reload as they are.
        assert_eq!(reason(r#"#table({"a"}, {{1}})"#, &[], false), None);
        // A runnable shared helper, referenced twice.
        assert_eq!(
            reason(
                "Table.Combine({Helper, Helper})",
                &[("Helper", r#"#table({"a"}, {{1}})"#)],
                false
            ),
            None
        );
        // AzureStorage.Blobs through a configured blob map.
        assert_eq!(
            reason(
                r#"AzureStorage.Blobs("https://example.invalid")"#,
                &[],
                true
            ),
            None
        );
        // A recursive function query can terminate: not a cycle.
        assert_eq!(
            reason(
                "Fx(3)",
                &[("Fx", "(n) => if n <= 0 then 0 else Fx(n - 1)")],
                false
            ),
            None
        );
    }

    #[test]
    fn unrunnable_queries_are_named() {
        assert!(
            reason(r#"Csv.Document(File.Contents("C:\data.csv"))"#, &[], false)
                .is_some_and(|why| why.contains("File.Contents"))
        );
        assert!(
            reason(
                r#"AzureStorage.Blobs("https://example.invalid")"#,
                &[],
                false
            )
            .is_some_and(|why| why.contains("AzureStorage.Blobs"))
        );
        // Through a shared helper.
        assert!(
            reason(
                "Helper",
                &[("Helper", r#"File.Contents("C:\data.csv")"#)],
                false
            )
            .is_some_and(|why| why.contains("File.Contents"))
        );
        // A section access has no section in a model partition.
        assert!(
            reason("Section1!Sales", &[], false).is_some_and(|why| why.contains("Section1!Sales"))
        );
    }

    #[test]
    fn cyclic_queries_are_unrunnable() {
        // A table reading itself (its own query is a shared entry).
        assert!(
            reason("Sales", &[("Sales", "Sales")], false).is_some_and(|why| why.contains("cycle"))
        );
        // Mutually cyclic helpers.
        assert!(
            reason("A", &[("A", "B"), ("B", "A")], false).is_some_and(|why| why.contains("cycle"))
        );
    }
}
