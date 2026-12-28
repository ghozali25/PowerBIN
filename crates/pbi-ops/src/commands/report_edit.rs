//! Report page, visual and field-well authoring commands.

use pbi_model::{
    AddPage, AddVisual, AddVisualField, ChangeVisualType, DeletePage, DeleteVisual, FieldExpr,
    Filter, FilterKind, HistoryResult, MoveVisualField, ObjectId, Page, Position, PropValue,
    RemoveVisualField, RenamePage, ReplaceObjects, Report, SetPageVisuals, Snapshot, Visual,
    VisualKind, has_series_y_exclusion, names_eq, well_summarizes_columns, wells_for_visual_type,
};
use pbi_session::Session;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::edit::{DocumentEditOut, visual_target};
use super::{BASE, SINCE_0_4_0, SINCE_0_6_0, doc};
use crate::command::{Category, Command, CommandMeta};
use crate::ctx::Ctx;
use crate::error::OpError;
use crate::resolve;
use crate::workspace::{DocEntry, Workspace};

// ---------------------------------------------------------------------------
// Shared outputs & helpers
// ---------------------------------------------------------------------------

/// Capability metadata for one data role on a visual type.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VisualWellOut {
    pub role: String,
    pub display_name: String,
    pub max_fields: usize,
    pub accepts_measures: bool,
}

/// Result of `report.visual.wells`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VisualWellsOut {
    pub visual_type: String,
    pub has_series_y_exclusion: bool,
    pub wells: Vec<VisualWellOut>,
}

/// One bound projection returned by visual authoring commands.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BoundFieldOut {
    pub role: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub table: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    pub is_measure: bool,
}

/// Result of visual authoring commands (`visual.add`, `changeType`, field edits).
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VisualEditOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    pub page: String,
    pub visual: String,
    pub visual_type: String,
    pub fields: Vec<BoundFieldOut>,
}

/// Result of page creation and rename commands (`page.add`, `page.rename`).
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PageEditOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    pub page: String,
    pub display_name: String,
}

async fn apply_visual_edit(
    ws: &Workspace,
    ctx: &Ctx,
    doc_id: &str,
    report: Option<&str>,
    page: Option<&str>,
    visual_name: &str,
    cmd: impl pbi_model::Command + 'static,
) -> Result<VisualEditOut, OpError> {
    let entry = doc(ws, doc_id)?;
    let result = entry.session().execute_document_command(cmd).await?;
    visual_edit_out(ctx, &entry, &result, report, page, visual_name)
}

fn visual_edit_out(
    ctx: &Ctx,
    entry: &DocEntry,
    result: &HistoryResult,
    report: Option<&str>,
    page: Option<&str>,
    visual_name: &str,
) -> Result<VisualEditOut, OpError> {
    let edit = DocumentEditOut::committed(ctx, entry, result);
    let session = entry.session();
    let ri = resolve::report_index(session, report)?;
    let rep = resolve::report_at(session, ri)?;
    let pi = resolve::page_index(&rep, page)?;
    let pg = rep
        .pages
        .get(pi)
        .ok_or_else(|| OpError::not_found("no such page"))?;
    let v = resolve::visual(pg, visual_name)?;
    let fields = v
        .projections
        .iter()
        .map(|p| BoundFieldOut {
            role: p.role.clone(),
            label: p.label().to_owned(),
            table: p.field.entity().map(str::to_owned),
            field: p.field.property().map(str::to_owned),
            is_measure: p.field.is_measure(),
        })
        .collect();
    Ok(VisualEditOut {
        changed: edit.changed,
        revision: edit.revision,
        dirty: edit.dirty,
        changed_object_ids: edit.changed_object_ids,
        page: pg.name.clone(),
        visual: v.name.clone(),
        visual_type: v.visual_type.clone(),
        fields,
    })
}

fn page_target(
    session: &Session,
    report: Option<&str>,
    page: Option<&str>,
) -> Result<(Report, usize, Page), OpError> {
    let ri = resolve::report_index(session, report)?;
    let rep = resolve::report_at(session, ri)?;
    let pi = resolve::page_index(&rep, page)?;
    let pg = rep
        .pages
        .get(pi)
        .cloned()
        .ok_or_else(|| OpError::not_found("no such page"))?;
    Ok((rep, pi, pg))
}

fn parse_field_ref(session: &Session, report_idx: usize, raw: &str) -> Result<FieldExpr, OpError> {
    let text = raw.trim();
    if let Some(measure) = text.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
        let name = measure.replace("]]", "]");
        if name.trim().is_empty() {
            return Err(OpError::invalid_params("field measure name is empty"));
        }
        return Ok(FieldExpr::measure("", name));
    }
    let (table, prop) = if let Some(bracket) = text.find('[') {
        let Some(inner) = text.get(bracket + 1..).and_then(|s| s.strip_suffix(']')) else {
            return Err(OpError::invalid_params(format!(
                "invalid field reference '{raw}': expected Table[Field], [Measure] or Table.Field"
            )));
        };
        let t = text[..bracket].trim();
        let t = t
            .strip_prefix('\'')
            .and_then(|s| s.strip_suffix('\''))
            .map(|s| s.replace("''", "'"))
            .unwrap_or_else(|| t.to_owned());
        (t, inner.replace("]]", "]"))
    } else if let Some((t, p)) = text.split_once('.') {
        (t.trim().to_owned(), p.trim().to_owned())
    } else {
        return Err(OpError::invalid_params(format!(
            "invalid field reference '{raw}': expected Table[Field], [Measure] or Table.Field"
        )));
    };
    if table.is_empty() || prop.trim().is_empty() {
        return Err(OpError::invalid_params(format!(
            "invalid field reference '{raw}': missing table or field name"
        )));
    }
    // Check whether (table, prop) names a measure in the model or report.
    let doc = session.document();
    let is_model_measure = doc
        .model
        .as_ref()
        .and_then(|m| m.table(&table))
        .is_some_and(|t| t.measure(&prop).is_some());
    let is_report_measure = doc
        .reports
        .get(report_idx)
        .and_then(|r| r.measure(&prop))
        .is_some_and(|m| names_eq(&m.table, &table));
    if is_model_measure || is_report_measure {
        Ok(FieldExpr::measure(table, prop))
    } else {
        Ok(FieldExpr::column(table, prop))
    }
}

/// Refuses a column (an implicit measure) in a well that summarizes
/// columns when the model discourages implicit measures (M11.10).
fn check_implicit_measure(
    session: &Session,
    visual_type: &str,
    role: &str,
    field: &FieldExpr,
) -> Result<(), OpError> {
    if field.is_measure() || !well_summarizes_columns(visual_type, role) {
        return Ok(());
    }
    let document = session.document();
    let Some(model) = document.model.as_ref() else {
        return Ok(());
    };
    // A field parameter's column switches between fields; it is not summarized.
    let is_field_parameter = field
        .entity()
        .and_then(|t| model.table(t))
        .is_some_and(pbi_core::field_parameter::is_field_parameter);
    if model.discourage_implicit_measures && !is_field_parameter {
        return Err(OpError::invalid_params(format!(
            "the model discourages implicit measures: the '{role}' well of a {visual_type} takes measures, not columns to summarize"
        )));
    }
    Ok(())
}

fn next_page_display_name(report: &Report) -> String {
    let mut n = 1usize;
    loop {
        let candidate = format!("Page {n}");
        if !report
            .pages
            .iter()
            .any(|p| names_eq(&p.display_name, &candidate))
        {
            return candidate;
        }
        n += 1;
    }
}

fn check_rect(x: f64, y: f64, width: f64, height: f64) -> Result<(), OpError> {
    if !x.is_finite() || !y.is_finite() {
        return Err(OpError::invalid_params("x and y must be finite numbers"));
    }
    if !(width.is_finite() && width > 0.0 && height.is_finite() && height > 0.0) {
        return Err(OpError::invalid_params(
            "width and height must be positive finite numbers",
        ));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// report.visual.wells
// ---------------------------------------------------------------------------

/// `report.visual.wells`.
#[derive(Debug)]
pub struct ReportVisualWells;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct VisualWellsParams {
    /// PBIR `visualType` (e.g. `clusteredColumnChart`, `card`, `slicer`).
    pub visual_type: String,
}

impl Command for ReportVisualWells {
    type Params = VisualWellsParams;
    type Output = VisualWellsOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.wells",
            title: "List visual field wells",
            summary: "Returns the data roles, limits and measure support of a visual type.",
            category: Category::Inspect,
            examples: &[(
                "Clustered column chart wells",
                r#"{"visualType": "clusteredColumnChart"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(_ws: &Workspace, p: Self::Params, _ctx: &Ctx) -> Result<Self::Output, OpError> {
        let wells = wells_for_visual_type(p.visual_type.trim())
            .iter()
            .map(|w| VisualWellOut {
                role: w.role.to_owned(),
                display_name: w.display_name.to_owned(),
                max_fields: w.max_fields,
                accepts_measures: w.accepts_measures,
            })
            .collect();
        Ok(VisualWellsOut {
            has_series_y_exclusion: has_series_y_exclusion(p.visual_type.trim()),
            visual_type: p.visual_type,
            wells,
        })
    }
}

// ---------------------------------------------------------------------------
// report.visual.add & report.visual.delete
// ---------------------------------------------------------------------------

/// `report.visual.add`.
#[derive(Debug)]
pub struct ReportVisualAdd;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddVisualParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// PBIR visual type (e.g. `clusteredColumnChart`, `card`, `tableEx`).
    pub visual_type: String,
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    /// Optional explicit folder ID; defaults to a fresh 20-hex identifier.
    #[serde(default)]
    pub name: Option<String>,
    /// Optional `visual.objects` verbatim (e.g. a shape's `tileShape`, an image's
    /// `general.imageUrl` data URI, a button's `visualLink`); at most 8 MiB of JSON.
    #[serde(default)]
    pub objects: Option<serde_json::Value>,
    /// Optional `visual.visualContainerObjects` verbatim (title, background, …).
    #[serde(default)]
    pub container_objects: Option<serde_json::Value>,
}

impl Command for ReportVisualAdd {
    type Params = AddVisualParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.add",
            title: "Add a visual",
            summary: "Adds a new visual container to a report page as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Add a column chart",
                r#"{"docId": "d1", "page": "1", "visualType": "clusteredColumnChart", "x": 40, "y": 40, "width": 400, "height": 280}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let visual_type = p.visual_type.trim();
        if visual_type.is_empty() {
            return Err(OpError::invalid_params("visualType cannot be empty"));
        }
        let (x, y) = (p.x.unwrap_or(0.0), p.y.unwrap_or(0.0));
        let (width, height) = (p.width.unwrap_or(360.0), p.height.unwrap_or(240.0));
        check_rect(x, y, width, height)?;

        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let name = match p
            .name
            .map(|n| n.trim().to_owned())
            .filter(|n| !n.is_empty())
        {
            Some(n) => n,
            None => session.new_pbir_id(|id| pg.visual(id).is_some()),
        };
        let z = pg
            .visuals
            .iter()
            .map(|v| v.position.z)
            .fold(0.0_f64, f64::max)
            + 1000.0;
        let schema = pg.visuals.iter().find_map(|v| v.schema.clone());
        for bag in [&p.objects, &p.container_objects].into_iter().flatten() {
            if !bag.is_object() {
                return Err(OpError::invalid_params(
                    "objects and containerObjects must be JSON objects",
                ));
            }
            if bag.to_string().len() > 8 * 1024 * 1024 {
                return Err(OpError::invalid_params("objects JSON is larger than 8 MiB"));
            }
        }
        let visual = Visual {
            id: ObjectId::UNASSIGNED,
            name: name.clone(),
            schema,
            visual_type: visual_type.to_owned(),
            position: Position {
                x,
                y,
                z,
                width,
                height,
                ..Position::default()
            },
            objects: p.objects.clone().unwrap_or(serde_json::Value::Null),
            container_objects: p
                .container_objects
                .clone()
                .unwrap_or(serde_json::Value::Null),
            ..Visual::default()
        };
        let result = session
            .execute_document_command(AddVisual {
                page: pg.id,
                visual,
                index: None,
            })
            .await?;
        visual_edit_out(
            ctx,
            &entry,
            &result,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
        )
    }
}

/// `report.visual.delete`.
#[derive(Debug)]
pub struct ReportVisualDelete;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeleteVisualParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    pub visual: String,
}

impl Command for ReportVisualDelete {
    type Params = DeleteVisualParams;
    type Output = DocumentEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.delete",
            title: "Delete a visual",
            summary: "Removes a visual from a report page as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Delete a visual",
                r#"{"docId": "d1", "page": "1", "visual": "f7a9c9413fef68532313"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (pg, idx) = visual_target(session, p.report.as_deref(), p.page.as_deref(), &p.visual)?;
        let id = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?
            .id;
        let result = session
            .execute_document_command(DeleteVisual { visual: id })
            .await?;
        Ok(DocumentEditOut::committed(ctx, &entry, &result))
    }
}

// ---------------------------------------------------------------------------
// report.visual.ungroup & report.visual.group
// ---------------------------------------------------------------------------

/// `report.visual.ungroup`.
#[derive(Debug)]
pub struct ReportVisualUngroup;

impl Command for ReportVisualUngroup {
    type Params = DeleteVisualParams;
    type Output = DocumentEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.ungroup",
            title: "Ungroup a visual group",
            summary: "Removes a visual group container; its visuals become individually selectable at their page positions, as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Ungroup KPI cards",
                r#"{"docId": "d1", "page": "1", "visual": "kpiGroup"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let visuals = pg
            .ungrouped_visuals(&p.visual)
            .ok_or_else(|| OpError::not_found(format!("no visual group '{}'", p.visual)))?;
        let result = session
            .execute_document_command(SetPageVisuals {
                page: pg.id,
                visuals,
                label: format!("Ungroup '{}'", p.visual),
            })
            .await?;
        Ok(DocumentEditOut::committed(ctx, &entry, &result))
    }
}

/// `report.visual.group`.
#[derive(Debug)]
pub struct ReportVisualGroup;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GroupVisualsParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// Names of at least two visuals to group.
    pub visuals: Vec<String>,
    #[serde(default)]
    pub display_name: Option<String>,
}

impl Command for ReportVisualGroup {
    type Params = GroupVisualsParams;
    type Output = DocumentEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.group",
            title: "Group visuals",
            summary: "Groups two or more visuals into a new visual group container as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Group KPI cards",
                r#"{"docId": "d1", "page": "1", "visuals": ["card1", "card2"], "displayName": "KPI cards"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let name = session.new_pbir_id(|id| pg.visual(id).is_some());
        let mut visuals = pg
            .grouped_visuals(
                &p.visuals,
                &name,
                p.display_name.as_deref().unwrap_or("Group"),
            )
            .ok_or_else(|| OpError::invalid_params("group needs at least two existing visuals"))?;
        if let Some(g) = visuals.first_mut() {
            g.kind = VisualKind::Group;
        }
        let result = session
            .execute_document_command(SetPageVisuals {
                page: pg.id,
                visuals,
                label: "Group visuals".to_owned(),
            })
            .await?;
        Ok(DocumentEditOut::committed(ctx, &entry, &result))
    }
}

// ---------------------------------------------------------------------------
// report.visual.changeType & field-well commands
// ---------------------------------------------------------------------------

/// `report.visual.changeType`.
#[derive(Debug)]
pub struct ReportVisualChangeType;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChangeVisualTypeParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    pub visual: String,
    pub visual_type: String,
}

impl Command for ReportVisualChangeType {
    type Params = ChangeVisualTypeParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.changeType",
            title: "Change visual type",
            summary: "Switches a visual's visualType and prunes incompatible wells as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Switch to pie chart",
                r#"{"docId": "d1", "page": "1", "visual": "v1", "visualType": "pieChart"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let (pg, idx) = visual_target(
            entry.session(),
            p.report.as_deref(),
            p.page.as_deref(),
            &p.visual,
        )?;
        let visual = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?;
        let name = visual.name.clone();
        let id = visual.id;
        apply_visual_edit(
            ws,
            ctx,
            &p.doc_id,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
            ChangeVisualType {
                visual: id,
                visual_type: p.visual_type,
            },
        )
        .await
    }
}

/// `report.visual.addField`.
#[derive(Debug)]
pub struct ReportVisualAddField;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddVisualFieldParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    pub visual: String,
    /// Well role (`Category`, `Series`, `Y`, `Values`, `Rows`, `Columns`, …).
    pub role: String,
    /// Field reference: `Table[Column]`, `[Measure]`, `Table[Measure]`, or `Table.Column`.
    pub field: String,
    #[serde(default)]
    pub index: Option<usize>,
}

impl Command for ReportVisualAddField {
    type Params = AddVisualFieldParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.addField",
            title: "Bind field to visual well",
            summary: "Adds a model column or measure to a visual's data well as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Add column to axis",
                r#"{"docId": "d1", "page": "1", "visual": "v1", "role": "Category", "field": "Sales[Region]"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let ri = resolve::report_index(session, p.report.as_deref())?;
        let (pg, idx) = visual_target(session, p.report.as_deref(), p.page.as_deref(), &p.visual)?;
        let visual = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?;
        let name = visual.name.clone();
        let id = visual.id;
        let field = parse_field_ref(session, ri, &p.field)?;
        check_implicit_measure(session, &visual.visual_type, &p.role, &field)?;
        apply_visual_edit(
            ws,
            ctx,
            &p.doc_id,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
            AddVisualField {
                visual: id,
                role: p.role,
                field,
                index: p.index,
            },
        )
        .await
    }
}

/// The stored projection role behind a well role: a single-well visual
/// (a slicer's Field well) may store its field under another role, and
/// the pane addresses it by the well role (`Values`). Removing by the
/// well role alone found nothing and the bound field could not be
/// unbound. Only a visual whose projections live in exactly one other
/// role resolves this way; anything ambiguous keeps the given role.
fn resolve_well_role(visual: &pbi_model::Visual, role: &str) -> String {
    if visual.projections_for(role).next().is_some() {
        return role.to_owned();
    }
    match visual.roles().as_slice() {
        [only] => (*only).to_owned(),
        _ => role.to_owned(),
    }
}

/// `report.visual.removeField`.
#[derive(Debug)]
pub struct ReportVisualRemoveField;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RemoveVisualFieldParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    pub visual: String,
    pub role: String,
    pub index: usize,
}

impl Command for ReportVisualRemoveField {
    type Params = RemoveVisualFieldParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.removeField",
            title: "Remove field from visual well",
            summary: "Unbinds a field from a visual's data well as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Remove first Category field",
                r#"{"docId": "d1", "page": "1", "visual": "v1", "role": "Category", "index": 0}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let (pg, idx) = visual_target(
            entry.session(),
            p.report.as_deref(),
            p.page.as_deref(),
            &p.visual,
        )?;
        let visual = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?;
        let name = visual.name.clone();
        let id = visual.id;
        let role = resolve_well_role(visual, &p.role);
        apply_visual_edit(
            ws,
            ctx,
            &p.doc_id,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
            RemoveVisualField {
                visual: id,
                role,
                index: p.index,
            },
        )
        .await
    }
}

/// `report.visual.moveField`.
#[derive(Debug)]
pub struct ReportVisualMoveField;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MoveVisualFieldParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    pub visual: String,
    pub role: String,
    pub index: usize,
    #[serde(default)]
    pub to_role: Option<String>,
    #[serde(default)]
    pub to_index: Option<usize>,
}

impl Command for ReportVisualMoveField {
    type Params = MoveVisualFieldParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.moveField",
            title: "Move or reorder visual field",
            summary: "Reorders a bound field within its well or moves it across wells as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Move first Y field to index 1",
                r#"{"docId": "d1", "page": "1", "visual": "v1", "role": "Y", "index": 0, "toIndex": 1}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let (pg, idx) = visual_target(
            entry.session(),
            p.report.as_deref(),
            p.page.as_deref(),
            &p.visual,
        )?;
        let visual = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?;
        if let Some(to_role) = p.to_role.as_deref().filter(|r| *r != p.role)
            && let Some(moved) = visual.projections_for(&p.role).nth(p.index)
        {
            check_implicit_measure(entry.session(), &visual.visual_type, to_role, &moved.field)?;
        }
        let name = visual.name.clone();
        let id = visual.id;
        let role = resolve_well_role(visual, &p.role);
        let to_role = p
            .to_role
            .map(|r| if r == p.role { role.clone() } else { r });
        apply_visual_edit(
            ws,
            ctx,
            &p.doc_id,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
            MoveVisualField {
                visual: id,
                role,
                index: p.index,
                to_role,
                to_index: p.to_index,
            },
        )
        .await
    }
}

// ---------------------------------------------------------------------------
// report.page.add / rename / delete
// ---------------------------------------------------------------------------

/// `report.page.add`.
#[derive(Debug)]
pub struct ReportPageAdd;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddPageParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub index: Option<usize>,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
}

impl Command for ReportPageAdd {
    type Params = AddPageParams;
    type Output = PageEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.page.add",
            title: "Add report page",
            summary: "Adds a new blank page to a report as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[("Add a page", r#"{"docId": "d1", "displayName": "Details"}"#)],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let width = p.width.unwrap_or(1280.0);
        let height = p.height.unwrap_or(720.0);
        check_rect(0.0, 0.0, width, height)?;

        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let ri = resolve::report_index(session, p.report.as_deref())?;
        let rep = resolve::report_at(session, ri)?;
        let display_name = match p
            .display_name
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty())
        {
            Some(s) => s,
            None => next_page_display_name(&rep),
        };
        let name = match p
            .name
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty())
        {
            Some(s) => s,
            None => session.new_pbir_id(|id| rep.page(id).is_some()),
        };
        let schema = rep.pages.iter().find_map(|pg| pg.schema.clone());
        let page = Page {
            id: ObjectId::UNASSIGNED,
            name: name.clone(),
            display_name: display_name.clone(),
            schema,
            width,
            height,
            ..Page::default()
        };
        let result = session
            .execute_document_command(AddPage {
                report: rep.id,
                page,
                index: p.index,
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(PageEditOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            page: name,
            display_name,
        })
    }
}

/// `report.page.rename`.
#[derive(Debug)]
pub struct ReportPageRename;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RenamePageParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    pub page: String,
    pub display_name: String,
}

impl Command for ReportPageRename {
    type Params = RenamePageParams;
    type Output = PageEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.page.rename",
            title: "Rename report page",
            summary: "Changes a report page's display name as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Rename first page",
                r#"{"docId": "d1", "page": "1", "displayName": "Summary"}"#,
            )],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), Some(&p.page))?;
        let display_name = p.display_name.trim().to_owned();
        let result = session
            .execute_document_command(RenamePage {
                page: pg.id,
                display_name: display_name.clone(),
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(PageEditOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            page: pg.name,
            display_name,
        })
    }
}

/// `report.page.delete`.
#[derive(Debug)]
pub struct ReportPageDelete;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeletePageParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    pub page: String,
}

impl Command for ReportPageDelete {
    type Params = DeletePageParams;
    type Output = DocumentEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.page.delete",
            title: "Delete report page",
            summary: "Removes a page from a report as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[("Delete page 2", r#"{"docId": "d1", "page": "2"}"#)],
            since: SINCE_0_4_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), Some(&p.page))?;
        let result = session
            .execute_document_command(DeletePage { page: pg.id })
            .await?;
        Ok(DocumentEditOut::committed(ctx, &entry, &result))
    }
}

// ---------------------------------------------------------------------------
// report.visual.duplicate, report.visual.copyFormat,
// report.visual.setSyncGroup, report.page.update
// (the ribbon's Clipboard, Format painter, Sync slicers and Design commands;
// enabled-by-state in the app, as in BIcraft's command scheme)
// ---------------------------------------------------------------------------

/// `report.visual.duplicate` (Copy + Paste, and Cut + Paste as a move).
#[derive(Debug)]
pub struct ReportVisualDuplicate;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DuplicateVisualParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    /// Source page (default: the active page).
    #[serde(default)]
    pub page: Option<String>,
    /// Name of the visual to copy (fields, filters and formatting included).
    pub visual: String,
    /// Page to paste on (default: the source page).
    #[serde(default)]
    pub target_page: Option<String>,
    /// Paste position (default: the source position offset by 24, clamped to the page).
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
}

impl Command for ReportVisualDuplicate {
    type Params = DuplicateVisualParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.duplicate",
            title: "Duplicate a visual",
            summary: "Copies a visual (fields, filters and formatting) onto a page as one undoable edit; visual groups cannot be duplicated.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Paste a copy of a card",
                r#"{"docId": "d1", "page": "1", "visual": "card1"}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (pg, idx) = visual_target(session, p.report.as_deref(), p.page.as_deref(), &p.visual)?;
        let source = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such visual"))?;
        if source.is_group() {
            return Err(OpError::invalid_params(
                "visual groups cannot be duplicated; ungroup first",
            ));
        }
        let (_, _, target) = page_target(
            session,
            p.report.as_deref(),
            p.target_page.as_deref().or(Some(&pg.name)),
        )?;
        let mut visual = source.clone();
        visual.id = ObjectId::UNASSIGNED;
        visual.name = session.new_pbir_id(|id| target.visual(id).is_some());
        visual.parent_group_name = None;
        visual.origin = None;
        visual.position.z = target
            .visuals
            .iter()
            .map(|v| v.position.z)
            .fold(0.0_f64, f64::max)
            + 1000.0;
        visual.position.x =
            p.x.unwrap_or(source.position.x + 24.0)
                .clamp(0.0, (target.width - visual.position.width).max(0.0));
        visual.position.y =
            p.y.unwrap_or(source.position.y + 24.0)
                .clamp(0.0, (target.height - visual.position.height).max(0.0));
        check_rect(
            visual.position.x,
            visual.position.y,
            visual.position.width,
            visual.position.height,
        )?;
        let name = visual.name.clone();
        let result = session
            .execute_document_command(AddVisual {
                page: target.id,
                visual,
                index: None,
            })
            .await?;
        visual_edit_out(
            ctx,
            &entry,
            &result,
            p.report.as_deref(),
            Some(&target.name),
            &name,
        )
    }
}

/// `report.visual.copyFormat` (Format painter).
#[derive(Debug)]
pub struct ReportVisualCopyFormat;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CopyFormatParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    /// Page of the target visual (default: the active page).
    #[serde(default)]
    pub page: Option<String>,
    /// Page of the source visual (default: `page`).
    #[serde(default)]
    pub source_page: Option<String>,
    /// Visual whose formatting (`objects` + `visualContainerObjects`) is copied.
    pub source: String,
    /// Visual that receives the formatting (its fields and position stay).
    pub target: String,
}

impl Command for ReportVisualCopyFormat {
    type Params = CopyFormatParams;
    type Output = VisualEditOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.copyFormat",
            title: "Copy visual formatting",
            summary: "Format painter: copies a visual's formatting objects onto another visual as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Paint a card's format onto another",
                r#"{"docId": "d1", "page": "1", "source": "card1", "target": "card2"}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (spg, sidx) = visual_target(
            session,
            p.report.as_deref(),
            p.source_page.as_deref().or(p.page.as_deref()),
            &p.source,
        )?;
        let source = spg
            .visuals
            .get(sidx)
            .ok_or_else(|| OpError::not_found("no such source visual"))?
            .clone();
        let (pg, idx) = visual_target(session, p.report.as_deref(), p.page.as_deref(), &p.target)?;
        let mut next = pg
            .visuals
            .get(idx)
            .ok_or_else(|| OpError::not_found("no such target visual"))?
            .clone();
        if next.id == source.id {
            return Err(OpError::invalid_params(
                "format painter source and target are the same visual",
            ));
        }
        next.objects = source.objects;
        next.container_objects = source.container_objects;
        let name = next.name.clone();
        let result = session
            .execute_document_command(ReplaceObjects {
                label: "Copy visual formatting".to_owned(),
                items: vec![Snapshot::Visual(next)],
            })
            .await?;
        visual_edit_out(
            ctx,
            &entry,
            &result,
            p.report.as_deref(),
            Some(&pg.name),
            &name,
        )
    }
}

/// Result of `report.visual.setSyncGroup`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SyncGroupOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    /// Slicers in the sync group after the edit (0 when unsynced).
    pub synced: usize,
    /// The sync group name (`Table[Column]`), or `null` when unsynced.
    pub group_name: Option<String>,
}

/// `report.visual.setSyncGroup` (View → Sync slicers).
#[derive(Debug)]
pub struct ReportVisualSetSyncGroup;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetSyncGroupParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// A slicer visual; every slicer of the report over the same field(s) follows.
    pub visual: String,
    /// `true`: sync the selections across pages; `false`: stop syncing.
    pub enabled: bool,
}

fn slicer_field_keys(v: &Visual) -> Vec<String> {
    v.projections_for("Values")
        .map(|p| {
            format!(
                "{}[{}]",
                p.field.entity().unwrap_or_default(),
                p.field.property().unwrap_or_default()
            )
        })
        .collect()
}

impl Command for ReportVisualSetSyncGroup {
    type Params = SetSyncGroupParams;
    type Output = SyncGroupOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.visual.setSyncGroup",
            title: "Sync slicers across pages",
            summary: "Puts every slicer over the same field(s) into one sync group (or removes the group), so a selection on one page applies on all, as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Sync the Region slicers",
                r#"{"docId": "d1", "page": "1", "visual": "regionSlicer", "enabled": true}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (rep, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let source = pg
            .visual(&p.visual)
            .ok_or_else(|| OpError::not_found(format!("no visual '{}'", p.visual)))?;
        if !matches!(
            source.visual_type.as_str(),
            "slicer" | "advancedSlicerVisual"
        ) {
            return Err(OpError::invalid_params(
                "only slicers can be synced across pages",
            ));
        }
        let fields = slicer_field_keys(source);
        if fields.is_empty() {
            return Err(OpError::invalid_params(
                "the slicer has no field yet; add one in the Visualizations pane first",
            ));
        }
        let group_name = fields.join(", ");
        let mut items = Vec::new();
        for page in &rep.pages {
            for v in &page.visuals {
                if !matches!(v.visual_type.as_str(), "slicer" | "advancedSlicerVisual")
                    || slicer_field_keys(v) != fields
                {
                    continue;
                }
                let mut next = v.clone();
                if p.enabled {
                    next.extra.insert(
                        "syncGroup".to_owned(),
                        PropValue::Json(serde_json::json!({
                            "groupName": group_name,
                            "fieldChanges": true,
                            "filterChanges": true,
                        })),
                    );
                } else {
                    next.extra.shift_remove("syncGroup");
                    next.extra.shift_remove("singleVisual.syncGroup");
                }
                if next != *v {
                    items.push(Snapshot::Visual(next));
                }
            }
        }
        let synced = if p.enabled {
            rep.pages
                .iter()
                .flat_map(|page| &page.visuals)
                .filter(|v| {
                    matches!(v.visual_type.as_str(), "slicer" | "advancedSlicerVisual")
                        && slicer_field_keys(v) == fields
                })
                .count()
        } else {
            0
        };
        let result = session
            .execute_document_command(ReplaceObjects {
                label: if p.enabled {
                    format!("Sync slicers '{group_name}'")
                } else {
                    format!("Stop syncing slicers '{group_name}'")
                },
                items,
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(SyncGroupOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            synced,
            group_name: p.enabled.then_some(group_name),
        })
    }
}

/// Result of `report.filter.clear` / `report.bookmark.add`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct FilterClearOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    /// The filter card that was cleared (it stays, showing (All)).
    pub filter: String,
    pub scope: String,
}

/// `report.filter.clear` (Filters pane eraser): clears one filter card's
/// condition, keeping the card, as one undoable edit.
#[derive(Debug)]
pub struct ReportFilterClear;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FilterClearParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// The visual holding the card (`scope: "visual"`).
    #[serde(default)]
    pub visual: Option<String>,
    /// `report`, `page` or `visual`.
    pub scope: String,
    /// Internal filter name (as `report.filters` returns it).
    pub filter: String,
}

impl Command for ReportFilterClear {
    type Params = FilterClearParams;
    type Output = FilterClearOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.filter.clear",
            title: "Clear a filter card",
            summary: "Clears one report, page or visual filter card's condition (the card stays, showing (All)) as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Clear the page's Region filter",
                r#"{"docId": "d1", "page": "1", "scope": "page", "filter": "Region"}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (rep, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let cleared = |f: &pbi_model::Filter| {
            pbi_render::query::persist::filter_with(f, None).map_err(|e| {
                OpError::invalid_params(format!("filter '{}' cannot be cleared: {e}", f.name))
            })
        };
        let (items, label) = match p.scope.as_str() {
            "report" => {
                let f = rep
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| {
                        OpError::not_found(format!("no report filter '{}'", p.filter))
                    })?;
                let mut filters = rep.filters.clone();
                for x in &mut filters {
                    if x.name == p.filter {
                        *x = cleared(x)?;
                    }
                }
                (
                    vec![Snapshot::ReportFilters {
                        report: rep.id,
                        filters,
                    }],
                    format!(
                        "Clear filter '{}'",
                        f.display_name.as_deref().unwrap_or(&f.name)
                    ),
                )
            }
            "page" => {
                let f = pg
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| OpError::not_found(format!("no page filter '{}'", p.filter)))?;
                let mut filters = pg.filters.clone();
                for x in &mut filters {
                    if x.name == p.filter {
                        *x = cleared(x)?;
                    }
                }
                (
                    vec![Snapshot::PageFilters {
                        page: pg.id,
                        filters,
                    }],
                    format!(
                        "Clear filter '{}'",
                        f.display_name.as_deref().unwrap_or(&f.name)
                    ),
                )
            }
            "visual" => {
                let visual_name = p.visual.as_deref().ok_or_else(|| {
                    OpError::invalid_params("scope \"visual\" needs the visual name")
                })?;
                let mut v = pg
                    .visual(visual_name)
                    .ok_or_else(|| OpError::not_found(format!("no visual '{visual_name}'")))?
                    .clone();
                let f = v
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| {
                        OpError::not_found(format!("no visual filter '{}'", p.filter))
                    })?;
                let label = format!(
                    "Clear filter '{}'",
                    f.display_name.as_deref().unwrap_or(&f.name)
                );
                for x in &mut v.filters {
                    if x.name == p.filter {
                        *x = cleared(x)?;
                    }
                }
                (vec![Snapshot::Visual(v)], label)
            }
            other => {
                return Err(OpError::invalid_params(format!(
                    "scope must be report, page or visual, not '{other}'"
                )));
            }
        };
        let result = session
            .execute_document_command(ReplaceObjects { label, items })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(FilterClearOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            filter: p.filter,
            scope: p.scope,
        })
    }
}

/// `report.filter.add` (Filters pane "Add data fields here"): adds an
/// (All) categorical filter card for a field, as one undoable edit.
#[derive(Debug)]
pub struct ReportFilterAdd;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FilterAddParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    #[serde(default)]
    pub visual: Option<String>,
    /// `report`, `page` or `visual`.
    pub scope: String,
    /// `Table[Field]` or `[Measure]`.
    pub field: String,
}

impl Command for ReportFilterAdd {
    type Params = FilterAddParams;
    type Output = FilterClearOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.filter.add",
            title: "Add a filter card",
            summary: "Adds an (All) filter card for a field at report, page or visual scope, as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Add a page Region filter",
                r#"{"docId": "d1", "page": "1", "scope": "page", "field": "Sales[Region]"}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let ri = resolve::report_index(session, p.report.as_deref())?;
        let (rep, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let parsed = parse_field_ref(session, ri, &p.field)?;
        let (field, _) =
            pbi_model::report_wells::resolve_field_in_document(&session.document(), ri, &parsed)
                .ok_or_else(|| OpError::not_found(format!("no field '{}'", p.field)))?;
        let display = field.property().unwrap_or_default().to_owned();
        let make = |existing: &[Filter]| -> Result<Filter, OpError> {
            if existing.iter().any(|f| f.field.as_ref() == Some(&field)) {
                return Err(OpError::invalid_params(format!(
                    "a filter for '{display}' already exists at this scope"
                )));
            }
            let mut name = display.clone();
            let mut n = 2;
            while existing.iter().any(|f| f.name == name) {
                name = format!("{display} {n}");
                n += 1;
            }
            Ok(Filter {
                name,
                display_name: Some(display.clone()),
                field: Some(field.clone()),
                kind: FilterKind::Categorical,
                ..Default::default()
            })
        };
        let (items, filter_name) = match p.scope.as_str() {
            "report" => {
                let f = make(&rep.filters)?;
                let name = f.name.clone();
                let mut filters = rep.filters.clone();
                filters.push(f);
                (
                    vec![Snapshot::ReportFilters {
                        report: rep.id,
                        filters,
                    }],
                    name,
                )
            }
            "page" => {
                let f = make(&pg.filters)?;
                let name = f.name.clone();
                let mut filters = pg.filters.clone();
                filters.push(f);
                (
                    vec![Snapshot::PageFilters {
                        page: pg.id,
                        filters,
                    }],
                    name,
                )
            }
            "visual" => {
                let visual_name = p.visual.as_deref().ok_or_else(|| {
                    OpError::invalid_params("scope \"visual\" needs the visual name")
                })?;
                let mut v = pg
                    .visual(visual_name)
                    .ok_or_else(|| OpError::not_found(format!("no visual '{visual_name}'")))?
                    .clone();
                let f = make(&v.filters)?;
                let name = f.name.clone();
                v.filters.push(f);
                (vec![Snapshot::Visual(v)], name)
            }
            other => {
                return Err(OpError::invalid_params(format!(
                    "scope must be report, page or visual, not '{other}'"
                )));
            }
        };
        let result = session
            .execute_document_command(ReplaceObjects {
                label: format!("Add filter '{display}'"),
                items,
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(FilterClearOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            filter: filter_name,
            scope: p.scope,
        })
    }
}

/// `report.filter.set` (Filters pane card editor): sets one filter
/// card's values (`IN {…}`, or `NOT IN` with `inverted`); an empty
/// list clears the condition, like `report.filter.clear`. Values are
/// display text converted by the field's data type (dates accept
/// `YYYY-MM-DD`, `m/d/yyyy` and `01-Mar-2025`, stored as ISO).
#[derive(Debug)]
pub struct ReportFilterSet;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FilterSetParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// The visual holding the card (`scope: "visual"`).
    #[serde(default)]
    pub visual: Option<String>,
    /// `report`, `page` or `visual`.
    pub scope: String,
    /// Internal filter name (as `report.filters` returns it).
    pub filter: String,
    /// The values to keep (empty clears the card to (All)).
    #[serde(default)]
    pub values: Vec<String>,
    /// Keep everything except `values` (`NOT IN`).
    #[serde(default)]
    pub inverted: bool,
}

/// One typed literal for a filter value, by the field's data type.
fn filter_literal(
    model: &pbi_model::Model,
    field: &FieldExpr,
    text: &str,
) -> Result<pbi_model::Literal, OpError> {
    use pbi_model::{DataType, Literal};
    let t = text.trim();
    let data_type = match field {
        FieldExpr::Column { entity, property } => {
            model.column(entity, property).map(|c| c.data_type.clone())
        }
        FieldExpr::Measure { .. } => Some(DataType::Double),
        _ => None,
    };
    let bad = |want: &str| OpError::invalid_params(format!("filter value '{text}' is not {want}"));
    Ok(match data_type {
        Some(DataType::Int64) => Literal::integer(
            t.replace([',', ' '], "")
                .parse::<i64>()
                .map_err(|_| bad("a whole number"))?,
        ),
        Some(DataType::Double) => Literal::double(
            t.replace([',', ' '], "")
                .parse::<f64>()
                .map_err(|_| bad("a number"))?,
        ),
        Some(DataType::Decimal) => Literal::decimal(
            t.replace([',', ' '], "")
                .parse::<f64>()
                .map_err(|_| bad("a number"))?,
        ),
        Some(DataType::Boolean) => match t.to_ascii_lowercase().as_str() {
            "true" => Literal::boolean(true),
            "false" => Literal::boolean(false),
            _ => return Err(bad("true or false")),
        },
        Some(DataType::DateTime) => {
            let iso = parse_filter_date(t).ok_or_else(|| bad("a date (YYYY-MM-DD)"))?;
            Literal::datetime(&format!("{iso}T00:00:00"))
        }
        _ => Literal::text(t),
    })
}

/// `YYYY-MM-DD`, `m/d/yyyy` or `01-Mar-2025` → `YYYY-MM-DD`.
fn parse_filter_date(t: &str) -> Option<String> {
    let t = t
        .strip_prefix("dt\"")
        .and_then(|s| s.strip_suffix('"'))
        .unwrap_or(t);
    let date_part = t.get(..10).unwrap_or(t);
    if let Ok(d) = chrono::NaiveDate::parse_from_str(date_part, "%Y-%m-%d") {
        return Some(d.to_string());
    }
    for fmt in ["%m/%d/%Y", "%d-%b-%Y", "%d %b %Y", "%b %d, %Y"] {
        if let Ok(d) = chrono::NaiveDate::parse_from_str(t, fmt) {
            return Some(d.to_string());
        }
    }
    None
}

impl Command for ReportFilterSet {
    type Params = FilterSetParams;
    type Output = FilterClearOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.filter.set",
            title: "Set a filter card's values",
            summary: "Sets one report, page or visual filter card to the given values (IN, or NOT IN when inverted; empty clears to (All)) as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Keep only the West and East regions on the page",
                r#"{"docId": "d1", "page": "1", "scope": "page", "filter": "Region", "values": ["West", "East"]}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (rep, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let model = session.revision_snapshot().model;
        let values: Vec<String> = p
            .values
            .iter()
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
            .collect();
        let set = |f: &Filter| -> Result<Filter, OpError> {
            let field = f.field.clone().ok_or_else(|| {
                OpError::invalid_params(format!(
                    "filter '{}' has no field to set values on",
                    f.name
                ))
            })?;
            let condition = if values.is_empty() {
                None
            } else {
                let rows = values
                    .iter()
                    .map(|v| filter_literal(&model, &field, v).map(|l| vec![l]))
                    .collect::<Result<Vec<_>, _>>()?;
                let inner = pbi_model::Condition::In {
                    exprs: vec![field],
                    values: rows,
                };
                Some(if p.inverted {
                    pbi_model::Condition::Not(Box::new(inner))
                } else {
                    inner
                })
            };
            pbi_render::query::persist::filter_with(f, condition.as_ref()).map_err(|e| {
                OpError::invalid_params(format!("filter '{}' cannot be set: {e}", f.name))
            })
        };
        let (items, label) = match p.scope.as_str() {
            "report" => {
                let f = rep
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| {
                        OpError::not_found(format!("no report filter '{}'", p.filter))
                    })?;
                let mut filters = rep.filters.clone();
                for x in &mut filters {
                    if x.name == p.filter {
                        *x = set(x)?;
                    }
                }
                (
                    vec![Snapshot::ReportFilters {
                        report: rep.id,
                        filters,
                    }],
                    format!(
                        "Set filter '{}'",
                        f.display_name.as_deref().unwrap_or(&f.name)
                    ),
                )
            }
            "page" => {
                let f = pg
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| OpError::not_found(format!("no page filter '{}'", p.filter)))?;
                let mut filters = pg.filters.clone();
                for x in &mut filters {
                    if x.name == p.filter {
                        *x = set(x)?;
                    }
                }
                (
                    vec![Snapshot::PageFilters {
                        page: pg.id,
                        filters,
                    }],
                    format!(
                        "Set filter '{}'",
                        f.display_name.as_deref().unwrap_or(&f.name)
                    ),
                )
            }
            "visual" => {
                let visual_name = p.visual.as_deref().ok_or_else(|| {
                    OpError::invalid_params("scope \"visual\" needs the visual name")
                })?;
                let mut v = pg
                    .visual(visual_name)
                    .ok_or_else(|| OpError::not_found(format!("no visual '{visual_name}'")))?
                    .clone();
                let f = v
                    .filters
                    .iter()
                    .find(|f| f.name == p.filter)
                    .ok_or_else(|| {
                        OpError::not_found(format!("no visual filter '{}'", p.filter))
                    })?;
                let label = format!(
                    "Set filter '{}'",
                    f.display_name.as_deref().unwrap_or(&f.name)
                );
                for x in &mut v.filters {
                    if x.name == p.filter {
                        *x = set(x)?;
                    }
                }
                (vec![Snapshot::Visual(v)], label)
            }
            other => {
                return Err(OpError::invalid_params(format!(
                    "scope must be report, page or visual, not '{other}'"
                )));
            }
        };
        let result = session
            .execute_document_command(ReplaceObjects { label, items })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(FilterClearOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            filter: p.filter,
            scope: p.scope,
        })
    }
}

/// Result of `report.bookmark.add`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkAddOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    /// Internal bookmark name.
    pub bookmark: String,
    pub display_name: String,
    /// Page the bookmark shows.
    pub page: String,
}

/// `report.bookmark.add` (Bookmarks pane Add): captures the current page,
/// its slicer selections and bookmark visibility as a new bookmark, as one
/// undoable edit.
#[derive(Debug)]
pub struct ReportBookmarkAdd;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookmarkAddParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// Display name in the Bookmarks pane (default: `Bookmark N`).
    #[serde(default)]
    pub display_name: Option<String>,
}

impl Command for ReportBookmarkAdd {
    type Params = BookmarkAddParams;
    type Output = BookmarkAddOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.bookmark.add",
            title: "Add a bookmark",
            summary: "Adds a bookmark capturing the current page and its slicer selections, as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "Bookmark the current page",
                r#"{"docId": "d1", "page": "1", "displayName": "West only"}"#,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let ri = resolve::report_index(session, p.report.as_deref())?;
        let (rep, pi, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let state = entry
            .canvas
            .capture_state(&session.revision_snapshot(), ri, pi)?;
        // Captured visual state as a bookmark diff: slicer selections merge
        // their general.filter, a cleared slicer removes it, visibility
        // overrides set the display mode.
        let mut containers = serde_json::Map::new();
        for v in &pg.visuals {
            let mut single = serde_json::Map::new();
            if pbi_render::query::is_slicer_type(&v.visual_type) {
                let selection = state.slicer_selections.get(&v.name);
                match pbi_render::query::persist::slicer_objects(v, selection) {
                    Ok(objects) => {
                        let filter = objects.pointer("/general/0/properties/filter").cloned();
                        let inverted = objects
                            .pointer("/general/0/properties/isInvertedSelectionMode")
                            .cloned();
                        if let Some(filter) = filter {
                            let mut props = serde_json::Map::new();
                            props.insert("filter".into(), filter);
                            if let Some(inv) = inverted {
                                props.insert("isInvertedSelectionMode".into(), inv);
                            }
                            single.insert(
                                "objects".into(),
                                serde_json::json!({
                                    "merge": { "general": [{ "properties": props }] }
                                }),
                            );
                        } else {
                            single.insert("objects".into(), serde_json::json!({
                                "remove": [{ "object": "general", "property": "filter", "selector": {} }]
                            }));
                        }
                    }
                    Err(reason) => {
                        return Err(OpError::invalid_params(format!(
                            "slicer '{}' cannot be captured: {reason}",
                            v.name
                        )));
                    }
                }
            }
            if let Some(hidden) = state.visibility.get(&v.name) {
                single.insert(
                    "display".into(),
                    serde_json::json!({
                        "mode": if *hidden { "hidden" } else { "visible" }
                    }),
                );
            }
            if !single.is_empty() {
                single.insert(
                    "visualType".into(),
                    serde_json::Value::String(v.visual_type.clone()),
                );
                containers.insert(
                    v.name.clone(),
                    serde_json::json!({ "singleVisual": single }),
                );
            }
        }
        let display_name = p
            .display_name
            .as_deref()
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .map(str::to_owned)
            .unwrap_or_else(|| {
                let mut n = rep.all_bookmarks().count() + 1;
                loop {
                    let candidate = format!("Bookmark {n}");
                    if !rep
                        .all_bookmarks()
                        .any(|b| names_eq(&b.display_name, &candidate))
                    {
                        break candidate;
                    }
                    n += 1;
                }
            });
        if rep
            .all_bookmarks()
            .any(|b| names_eq(&b.display_name, &display_name))
        {
            return Err(OpError::invalid_params(format!(
                "a bookmark named '{display_name}' already exists"
            )));
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let mut name = format!("{stamp:020x}");
        while rep.all_bookmarks().any(|b| b.name == name) {
            name.push('0');
        }
        let bookmark = pbi_model::Bookmark {
            name: name.clone(),
            display_name: display_name.clone(),
            children: Vec::new(),
            options: serde_json::Value::Null,
            exploration_state: serde_json::json!({
                "version": "1.3",
                "activeSection": pg.name,
                "sections": { pg.name.clone(): { "visualContainers": containers } }
            }),
        };
        let mut bookmarks = rep.bookmarks.clone();
        bookmarks.push(bookmark);
        let result = session
            .execute_document_command(ReplaceObjects {
                label: format!("Add bookmark '{display_name}'"),
                items: vec![Snapshot::ReportBookmarks {
                    report: rep.id,
                    bookmarks,
                }],
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(BookmarkAddOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            bookmark: name,
            display_name,
            page: pg.name,
        })
    }
}

/// `report.page.update` (Design → Page size / Page background / Wallpaper).
#[derive(Debug)]
pub struct ReportPageUpdate;

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdatePageParams {
    pub doc_id: String,
    #[serde(default)]
    pub report: Option<String>,
    #[serde(default)]
    pub page: Option<String>,
    /// New page width in page units (100–10000).
    #[serde(default)]
    pub width: Option<f64>,
    /// New page height in page units (100–10000).
    #[serde(default)]
    pub height: Option<f64>,
    /// Page background color `#RRGGBB`; an empty string removes it.
    #[serde(default)]
    pub background_color: Option<String>,
    /// Wallpaper (canvas around the page) color `#RRGGBB`; empty removes it.
    #[serde(default)]
    pub wallpaper_color: Option<String>,
}

/// Result of `report.page.update`.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct PageUpdateOut {
    pub changed: bool,
    pub revision: u64,
    pub dirty: bool,
    pub changed_object_ids: Vec<u64>,
    pub page: String,
    pub width: f64,
    pub height: f64,
}

fn literal(value: &str) -> serde_json::Value {
    serde_json::json!({ "expr": { "Literal": { "Value": value } } })
}

/// Sets (`#RRGGBB`) or removes (empty) one page color object (`background` / `outspace`),
/// keeping the page's other objects.
fn set_page_color(
    objects: &mut serde_json::Value,
    object: &str,
    color: &str,
) -> Result<(), OpError> {
    if !objects.is_object() {
        *objects = serde_json::json!({});
    }
    let map = objects
        .as_object_mut()
        .ok_or_else(|| OpError::invalid_params("page objects are not a JSON object"))?;
    if color.is_empty() {
        map.remove(object);
        return Ok(());
    }
    let valid = color.len() == 7
        && color.starts_with('#')
        && color[1..].chars().all(|c| c.is_ascii_hexdigit());
    if !valid {
        return Err(OpError::invalid_params(format!(
            "color '{color}' is not #RRGGBB"
        )));
    }
    map.insert(
        object.to_owned(),
        serde_json::json!([{
            "properties": {
                "color": { "solid": { "color": literal(&format!("'{color}'")) } },
                "transparency": literal("0L"),
            }
        }]),
    );
    Ok(())
}

impl Command for ReportPageUpdate {
    type Params = UpdatePageParams;
    type Output = PageUpdateOut;

    fn meta() -> CommandMeta {
        CommandMeta {
            id: "report.page.update",
            title: "Update page size and background",
            summary: "Sets a page's size, background color and wallpaper color as one undoable edit.",
            category: Category::Edit,
            mutates_document: true,
            examples: &[(
                "16:9 page with a light background",
                r##"{"docId": "d1", "page": "1", "width": 1280, "height": 720, "backgroundColor": "#F7F5EF"}"##,
            )],
            since: SINCE_0_6_0,
            ..BASE
        }
    }

    async fn run(ws: &Workspace, p: Self::Params, ctx: &Ctx) -> Result<Self::Output, OpError> {
        if p.width.is_none()
            && p.height.is_none()
            && p.background_color.is_none()
            && p.wallpaper_color.is_none()
        {
            return Err(OpError::invalid_params(
                "nothing to update: give width, height, backgroundColor or wallpaperColor",
            ));
        }
        for (label, v) in [("width", p.width), ("height", p.height)] {
            if let Some(v) = v
                && !(v.is_finite() && (100.0..=10000.0).contains(&v))
            {
                return Err(OpError::invalid_params(format!(
                    "{label} must be between 100 and 10000 page units"
                )));
            }
        }
        let entry = doc(ws, &p.doc_id)?;
        let session = entry.session();
        let (_, _, pg) = page_target(session, p.report.as_deref(), p.page.as_deref())?;
        let width = p.width.unwrap_or(pg.width);
        let height = p.height.unwrap_or(pg.height);
        let mut objects = pg.objects.clone();
        if let Some(color) = &p.background_color {
            set_page_color(&mut objects, "background", color.trim())?;
        }
        if let Some(color) = &p.wallpaper_color {
            set_page_color(&mut objects, "outspace", color.trim())?;
        }
        let result = session
            .execute_document_command(ReplaceObjects {
                label: "Update page".to_owned(),
                items: vec![Snapshot::PageProperties {
                    page: pg.id,
                    width,
                    height,
                    display_option: pg.display_option,
                    objects,
                }],
            })
            .await?;
        let edit = DocumentEditOut::committed(ctx, &entry, &result);
        Ok(PageUpdateOut {
            changed: edit.changed,
            revision: edit.revision,
            dirty: edit.dirty,
            changed_object_ids: edit.changed_object_ids,
            page: pg.name,
            width,
            height,
        })
    }
}
