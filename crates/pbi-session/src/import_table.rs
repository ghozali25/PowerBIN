//! Get data from a spreadsheet file: read an `.xlsx` sheet/table or a CSV
//! into plain text rows. The caller stores them as an Enter-data table, so
//! the imported data is part of the document (and of every save) instead of
//! depending on the source file staying where it was.

use std::path::PathBuf;

use pbi_m::value::value_to_text;
use pbi_m::xlsx::{DEFAULT_MAX_BYTES, inspect_workbook, read_workbook_item};

use crate::csv_load::{decode, read_bounded_bytes};
use crate::error::SessionError;
use crate::options::{CsvOptions, SessionLimits, XlsxSource};
use crate::refresh::runtime;
use crate::xlsx_load::{read_xlsx_bytes, xlsx_limits};

/// Most cells an imported table may hold. Imported rows are embedded in
/// the document query, so this matches the Enter-data table limit.
pub const MAX_IMPORT_CELLS: usize = 1_000_000;

/// A spreadsheet read as text: column names and rows (`None`: blank).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImportedTable {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
}

/// Makes header names usable as model columns: blanks become `ColumnN`,
/// duplicates get a numeric suffix (case-insensitive).
fn unique_columns(raw: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(raw.len());
    for (i, name) in raw.iter().enumerate() {
        let base = {
            let trimmed = name.trim();
            if trimmed.is_empty() {
                format!("Column{}", i + 1)
            } else {
                trimmed.to_owned()
            }
        };
        let mut candidate = base.clone();
        let mut n = 2usize;
        while out.iter().any(|c| c.eq_ignore_ascii_case(&candidate)) {
            candidate = format!("{base} {n}");
            n += 1;
        }
        out.push(candidate);
    }
    out
}

fn finish(
    columns: Vec<String>,
    mut rows: Vec<Vec<Option<String>>>,
) -> Result<ImportedTable, String> {
    if columns.is_empty() {
        return Err("the source has no columns".into());
    }
    let width = columns.len();
    if rows.len().saturating_mul(width) > MAX_IMPORT_CELLS {
        return Err(format!(
            "the source has more than {MAX_IMPORT_CELLS} cells; imported tables are stored in the document, so split it or aggregate it first"
        ));
    }
    for row in &mut rows {
        row.resize(width, None);
        row.truncate(width);
    }
    while rows.last().is_some_and(|r| {
        r.iter()
            .all(|c| c.as_deref().is_none_or(|v| v.trim().is_empty()))
    }) {
        rows.pop();
    }
    Ok(ImportedTable {
        columns: unique_columns(&columns),
        rows,
    })
}

fn read_xlsx(
    path: PathBuf,
    item: Option<String>,
    use_headers: bool,
    limits: &SessionLimits,
) -> Result<ImportedTable, SessionError> {
    let x_limits = xlsx_limits(limits);
    let max_file = limits.max_csv_bytes.max(DEFAULT_MAX_BYTES as u64);
    let bytes = read_xlsx_bytes(XlsxSource::Path(path), max_file, item.as_deref())?;
    let chosen = match item {
        Some(name) => name,
        None => {
            let items = inspect_workbook(&bytes, &x_limits).map_err(|e| SessionError::Xlsx {
                item: None,
                reason: e.to_string(),
            })?;
            items
                .iter()
                .find(|i| !i.hidden)
                .or_else(|| items.first())
                .map(|i| i.item.clone())
                .ok_or_else(|| SessionError::Xlsx {
                    item: None,
                    reason: "workbook contains no readable sheets or tables".into(),
                })?
        }
    };
    let table = read_workbook_item(&bytes, &chosen, None, use_headers, &x_limits).map_err(|e| {
        SessionError::Xlsx {
            item: Some(chosen.clone()),
            reason: e.to_string(),
        }
    })?;
    let columns: Vec<String> = table.column_names().iter().map(|n| n.to_string()).collect();
    let mut rows = Vec::with_capacity(table.row_count());
    for r in 0..table.row_count() {
        let mut row = Vec::with_capacity(columns.len());
        for c in 0..columns.len() {
            let cell = match table.cell(r, c) {
                Some(lazy) => match lazy.resolved() {
                    Ok(value) => value_to_text(&value),
                    // A formula error cell (#DIV/0!) used to import as
                    // a silent blank; name it instead of dropping it.
                    Err(e) => {
                        return Err(SessionError::Xlsx {
                            item: Some(chosen.clone()),
                            reason: format!(
                                "row {}, column '{}': {e}; fix the error cell or remove it before importing",
                                r + 1,
                                columns.get(c).map_or("", String::as_str)
                            ),
                        });
                    }
                },
                None => None,
            };
            row.push(cell.filter(|v| !v.is_empty()));
        }
        rows.push(row);
    }
    finish(columns, rows).map_err(|reason| SessionError::Xlsx {
        item: Some(chosen),
        reason,
    })
}

/// Delimiter of a CSV whose records use `;`, tab or `|` more than commas
/// (Indonesian/European Excel writes `;`). Only used when the caller left
/// the comma default. The first lines are scanned together: a title row
/// (`Sales report 2026`) above a `;`-delimited header used to make the
/// whole file import as one column. A candidate must appear on at least
/// two lines (or be the only delimiter present) so one stray `;` in a
/// comma file's text cell cannot win.
fn detect_delimiter(text: &str) -> u8 {
    let candidates = [b',', b';', b'\t', b'|'];
    // Per candidate: (lines containing it, total occurrences).
    let mut stats = [(0usize, 0usize); 4];
    for line in text.lines().filter(|l| !l.trim().is_empty()).take(10) {
        let mut counts = [0usize; 4];
        let mut quoted = false;
        for b in line.bytes() {
            if b == b'"' {
                quoted = !quoted;
            } else if !quoted {
                for (i, d) in candidates.iter().enumerate() {
                    if b == *d {
                        counts[i] += 1;
                    }
                }
            }
        }
        for (i, n) in counts.iter().enumerate() {
            if *n > 0 {
                stats[i].0 += 1;
                stats[i].1 += n;
            }
        }
    }
    let best = (0..candidates.len())
        .filter(|&i| stats[i].1 > 0)
        .max_by_key(|&i| (stats[i].0, stats[i].1));
    match best {
        Some(i) if stats[i].0 >= 2 || stats.iter().filter(|s| s.1 > 0).count() == 1 => {
            candidates[i]
        }
        _ => b',',
    }
}

/// The `csv` reader skips empty lines outright, so an interior blank row
/// vanished and the imported row count changed silently. Rewrite each
/// interior empty line (outside a quoted field) as a quoted empty field,
/// which the reader returns as a one-field blank record that `finish`
/// pads to the table width. Leading/trailing blank lines stay as they
/// are (skipped / trimmed).
fn preserve_blank_rows(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut in_quotes = false;
    let mut seen_content = false;
    let mut i = 0;
    while i < bytes.len() {
        let at_line_start = i == 0 || bytes[i - 1] == b'\n';
        if at_line_start && !in_quotes && seen_content {
            // An empty line: `\n` or `\r\n` right at the line start.
            let nl = if bytes[i] == b'\n' {
                Some(i)
            } else if bytes[i] == b'\r' && bytes.get(i + 1) == Some(&b'\n') {
                Some(i + 1)
            } else {
                None
            };
            if let Some(nl) = nl
                && text[nl + 1..].chars().any(|c| !c.is_whitespace())
            {
                out.push_str("\"\"\n");
                i = nl + 1;
                continue;
            }
        }
        let b = bytes[i];
        if b == b'"' {
            if in_quotes && bytes.get(i + 1) == Some(&b'"') {
                out.push_str("\"\"");
                i += 2;
                continue;
            }
            in_quotes = !in_quotes;
        }
        if !b.is_ascii_whitespace() {
            seen_content = true;
        }
        // Push the whole UTF-8 char, not one byte of it.
        let ch_len = text[i..].chars().next().map_or(1, char::len_utf8);
        out.push_str(&text[i..i + ch_len]);
        i += ch_len;
    }
    out
}

fn parse_csv_text(text: &str, options: &CsvOptions) -> Result<ImportedTable, String> {
    let delimiter = if options.delimiter == ',' {
        detect_delimiter(text)
    } else {
        u8::try_from(u32::from(options.delimiter))
            .ok()
            .filter(u8::is_ascii)
            .ok_or_else(|| {
                format!(
                    "the delimiter {:?} is not an ASCII character",
                    options.delimiter
                )
            })?
    };
    let text = preserve_blank_rows(text);
    let mut reader = csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .has_headers(false)
        .flexible(true)
        .from_reader(text.as_bytes());
    let mut records: Vec<Vec<String>> = Vec::new();
    for record in reader.records() {
        let record = record.map_err(|e| format!("invalid CSV: {e}"))?;
        // Leading blank lines are not a header; interior blank rows are
        // data (dropping them silently changed the imported row count),
        // and trailing ones are trimmed by `finish`.
        if records.is_empty()
            && record.len() == 1
            && record.get(0).is_some_and(|f| f.trim().is_empty())
        {
            continue;
        }
        records.push(record.iter().map(str::to_owned).collect());
        if records
            .len()
            .saturating_mul(records.first().map_or(1, Vec::len))
            > MAX_IMPORT_CELLS + 4096
        {
            return Err(format!("the CSV has more than {MAX_IMPORT_CELLS} cells"));
        }
    }
    let Some(first) = records.first() else {
        return Err("the CSV is empty".into());
    };
    let width = records.iter().map(Vec::len).max().unwrap_or(0);
    if width == 0 {
        return Err("the CSV has no columns".into());
    }
    let (columns, data) = if options.has_header {
        let mut cols: Vec<String> = first.clone();
        cols.resize(width, String::new());
        (cols, records.into_iter().skip(1).collect::<Vec<_>>())
    } else {
        ((1..=width).map(|i| format!("Column{i}")).collect(), records)
    };
    let rows = data
        .into_iter()
        .map(|r| {
            r.into_iter()
                .map(|v| if v.is_empty() { None } else { Some(v) })
                .collect()
        })
        .collect();
    finish(columns, rows)
}

fn read_csv(
    path: PathBuf,
    options: &CsvOptions,
    limits: &SessionLimits,
) -> Result<ImportedTable, SessionError> {
    let err = |reason: String| SessionError::Csv {
        table: "import".into(),
        reason,
    };
    let bytes = match read_bounded_bytes(&path, limits.max_csv_bytes, "CSV")? {
        Ok(b) => b,
        Err(msg) => return Err(err(msg)),
    };
    let text = decode(&bytes, options.encoding.as_deref()).map_err(err)?;
    parse_csv_text(&text, options).map_err(err)
}

/// Reads CSV bytes fetched from a URL (Google Sheets / Excel online export).
pub fn parse_imported_csv(
    bytes: &[u8],
    options: &CsvOptions,
) -> Result<ImportedTable, SessionError> {
    let err = |reason: String| SessionError::Csv {
        table: "import".into(),
        reason,
    };
    let text = decode(bytes, options.encoding.as_deref()).map_err(err)?;
    parse_csv_text(&text, options).map_err(err)
}

/// Reads an `.xlsx` sheet/table (`item`, default first visible) or a CSV
/// file into text rows for a new table. `kind` is `xlsx` or `csv`.
pub async fn read_import_file(
    path: PathBuf,
    kind: &str,
    item: Option<String>,
    use_headers: bool,
    csv_options: CsvOptions,
    limits: SessionLimits,
) -> Result<ImportedTable, SessionError> {
    let handle = runtime()?;
    let kind = kind.to_owned();
    handle
        .spawn_blocking(move || match kind.as_str() {
            "xlsx" => read_xlsx(path, item, use_headers, &limits),
            "csv" => read_csv(path, &csv_options, &limits),
            other => Err(SessionError::Query {
                reason: format!("unsupported import kind '{other}'; use xlsx or csv"),
            }),
        })
        .await?
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    #[test]
    fn csv_headers_duplicates_and_semicolons() {
        let table = parse_csv_text(
            "Store;Sales;Sales;\nA;10;1;x\nB;20;2;y\n",
            &CsvOptions::default(),
        )
        .unwrap();
        assert_eq!(table.columns, ["Store", "Sales", "Sales 2", "Column4"]);
        assert_eq!(table.rows.len(), 2);
        assert_eq!(table.rows[0][1].as_deref(), Some("10"));
    }

    #[test]
    fn csv_title_row_and_interior_blank_row() {
        // A title row above a `;` header: delimiter detection must look
        // past the first line instead of importing one column.
        let table = parse_csv_text(
            "Sales report 2026\nStore;Sales\nA;10\n\nB;20\n",
            &CsvOptions::default(),
        )
        .unwrap();
        assert_eq!(table.columns, ["Sales report 2026", "Column2"]);
        // Header is the title row here, so the `;` header is data row 1;
        // the interior blank row is kept, not silently dropped.
        assert_eq!(table.rows.len(), 4);
        assert!(table.rows[2].iter().all(Option::is_none));
        let table = parse_csv_text("Store;Sales\nA;10\nB;20\n", &CsvOptions::default()).unwrap();
        assert_eq!(table.columns, ["Store", "Sales"]);
        assert_eq!(table.rows.len(), 2);
    }

    #[test]
    fn csv_without_header() {
        let table = parse_csv_text(
            "A,10\nB,20\n",
            &CsvOptions {
                has_header: false,
                ..CsvOptions::default()
            },
        )
        .unwrap();
        assert_eq!(table.columns, ["Column1", "Column2"]);
        assert_eq!(table.rows.len(), 2);
    }
}
