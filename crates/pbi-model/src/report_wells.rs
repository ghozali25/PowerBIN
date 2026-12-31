//! Field-well specifications and binding invariants per Power BI visual type.

use std::collections::HashMap;

use crate::command::CommandError;
use crate::document::Document;
use crate::names::names_eq;
use crate::query::{AggregationFunction, FieldExpr};
use crate::report::{Projection, Visual, VisualKind};
use crate::semantic::SummarizeBy;

/// Capability and cardinality constraints of one data role on a visual type.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WellSpec {
    pub role: &'static str,
    pub display_name: &'static str,
    pub max_fields: usize,
    pub accepts_measures: bool,
}

const fn well(
    role: &'static str,
    display_name: &'static str,
    max_fields: usize,
    accepts_measures: bool,
) -> WellSpec {
    WellSpec {
        role,
        display_name,
        max_fields,
        accepts_measures,
    }
}

const CARTESIAN_WELLS: &[WellSpec] = &[
    well("Category", "Axis", 16, false),
    well("Series", "Legend", 1, false),
    well("Y", "Values", 32, true),
    well("Tooltips", "Tooltips", 16, true),
];

const COMBO_WELLS: &[WellSpec] = &[
    well("Category", "Shared axis", 16, false),
    well("Series", "Column legend", 1, false),
    well("Y", "Column values", 32, true),
    well("Y2", "Line values", 32, true),
    well("Tooltips", "Tooltips", 16, true),
];

const PIE_WELLS: &[WellSpec] = &[
    well("Category", "Legend", 16, false),
    well("Y", "Values", 16, true),
    well("Tooltips", "Tooltips", 16, true),
];

/// Waterfall and funnel label their category well "Category", not
/// "Legend" (Desktop): sharing the pie wells mislabelled it and left
/// both without a Tooltips well.
const CATEGORY_VALUE_WELLS: &[WellSpec] = &[
    well("Category", "Category", 16, false),
    well("Y", "Values", 16, true),
    well("Tooltips", "Tooltips", 16, true),
];

const TREEMAP_WELLS: &[WellSpec] = &[
    well("Group", "Category", 16, false),
    well("Details", "Details", 16, false),
    well("Values", "Values", 16, true),
    well("Tooltips", "Tooltips", 16, true),
];

const SCATTER_WELLS: &[WellSpec] = &[
    well("Category", "Details", 16, false),
    well("Series", "Legend", 1, false),
    well("X", "X Axis", 1, true),
    well("Y", "Y Axis", 1, true),
    well("Size", "Size", 1, true),
    well("Tooltips", "Tooltips", 16, true),
];

const GAUGE_WELLS: &[WellSpec] = &[
    well("Y", "Value", 1, true),
    well("MinValue", "Minimum value", 1, true),
    well("MaxValue", "Maximum value", 1, true),
    well("TargetValue", "Target value", 1, true),
    well("Tooltips", "Tooltips", 16, true),
];

const KPI_WELLS: &[WellSpec] = &[
    well("Indicator", "Value", 1, true),
    well("TrendLine", "Trend axis", 1, false),
    well("Goal", "Target", 1, true),
    well("Tooltips", "Tooltips", 16, true),
];

const MAP_WELLS: &[WellSpec] = &[
    well("Category", "Location", 16, false),
    well("Series", "Legend", 1, false),
    well("Size", "Bubble size", 1, true),
    well("Y", "Values", 16, true),
    well("Tooltips", "Tooltips", 16, true),
];

const MATRIX_WELLS: &[WellSpec] = &[
    well("Rows", "Rows", 16, false),
    well("Columns", "Columns", 16, false),
    well("Values", "Values", 64, true),
];

const CARD_WELLS: &[WellSpec] = &[well("Values", "Fields", 1, true)];
const NEW_CARD_WELLS: &[WellSpec] = &[well("Data", "Data", 16, true)];
const MULTI_CARD_WELLS: &[WellSpec] = &[well("Values", "Fields", 32, true)];
const SLICER_WELLS: &[WellSpec] = &[well("Values", "Field", 1, false)];
const TABLE_WELLS: &[WellSpec] = &[well("Values", "Columns", 64, true)];
const DEFAULT_WELLS: &[WellSpec] = &[well("Values", "Values", 64, true)];
const NO_WELLS: &[WellSpec] = &[];

/// Data roles accepted by `visual_type` in display order.
pub fn wells_for_visual_type(visual_type: &str) -> &'static [WellSpec] {
    known_wells(visual_type).unwrap_or(DEFAULT_WELLS)
}

/// The wells of a visual type DashCraft knows, `None` for other types.
fn known_wells(visual_type: &str) -> Option<&'static [WellSpec]> {
    Some(match visual_type {
        "barChart"
        | "columnChart"
        | "clusteredBarChart"
        | "clusteredColumnChart"
        | "stackedBarChart"
        | "stackedColumnChart"
        | "hundredPercentStackedBarChart"
        | "hundredPercentStackedColumnChart"
        | "lineChart"
        | "areaChart"
        | "stackedAreaChart"
        | "hundredPercentStackedAreaChart"
        | "ribbonChart" => CARTESIAN_WELLS,
        "lineStackedColumnComboChart" | "lineClusteredColumnComboChart" => COMBO_WELLS,
        "pieChart" | "donutChart" => PIE_WELLS,
        "funnel" | "waterfallChart" => CATEGORY_VALUE_WELLS,
        "treemap" => TREEMAP_WELLS,
        "scatterChart" => SCATTER_WELLS,
        "gauge" => GAUGE_WELLS,
        "kpi" => KPI_WELLS,
        "card" => CARD_WELLS,
        "cardVisual" => NEW_CARD_WELLS,
        "multiRowCard" => MULTI_CARD_WELLS,
        "slicer" | "advancedSlicerVisual" | "listSlicer" | "textSlicer" => SLICER_WELLS,
        "tableEx" | "table" => TABLE_WELLS,
        "pivotTable" | "matrix" => MATRIX_WELLS,
        "map" | "filledMap" | "shapeMap" | "azureMap" => MAP_WELLS,
        "" | "textbox" | "image" | "shape" | "basicShape" | "actionButton"
        | "bookmarkNavigator" | "pageNavigator" | "group" => NO_WELLS,
        _ => return None,
    })
}

/// Well metadata for `role` on `visual_type`.
pub fn well_spec(visual_type: &str, role: &str) -> Option<&'static WellSpec> {
    wells_for_visual_type(visual_type)
        .iter()
        .find(|w| w.role == role)
}

/// Whether a column bound to `role` on `visual_type` is summarized (an
/// implicit measure, such as the Sum of a numeric column in a chart's
/// values). Table and multi-row card values group columns instead, and
/// visual types without a known well list are not judged.
pub fn well_summarizes_columns(visual_type: &str, role: &str) -> bool {
    if matches!(visual_type, "tableEx" | "table" | "multiRowCard")
        || known_wells(visual_type).is_none()
    {
        return false;
    }
    well_spec(visual_type, role).is_some_and(|w| w.accepts_measures)
}

/// True when `Series` (Legend) and multiple `Y` values cannot coexist.
pub fn has_series_y_exclusion(visual_type: &str) -> bool {
    matches!(
        visual_type,
        "barChart"
            | "columnChart"
            | "clusteredBarChart"
            | "clusteredColumnChart"
            | "hundredPercentStackedBarChart"
            | "hundredPercentStackedColumnChart"
            | "lineChart"
            | "areaChart"
            | "stackedAreaChart"
            | "hundredPercentStackedAreaChart"
            | "ribbonChart"
            | "lineStackedColumnComboChart"
            | "lineClusteredColumnComboChart"
    )
}

/// Resolves `field` (preserving any `Aggregation` wrapper) against the
/// semantic model and `report`'s report-level measures, returning the
/// canonical spelling and whether the field is a measure.
pub fn resolve_field_in_document(
    doc: &Document,
    report_index: usize,
    field: &FieldExpr,
) -> Option<(FieldExpr, bool)> {
    let base = match field.base() {
        FieldExpr::Column { entity, property } => {
            let model = doc.model.as_ref()?;
            let t = model.table(entity)?;
            let c = t.column(property)?;
            FieldExpr::column(&t.name, &c.name)
        }
        FieldExpr::Measure { entity, property } => {
            let model_hit = doc.model.as_ref().and_then(|m| {
                if entity.is_empty() {
                    m.tables
                        .iter()
                        .find_map(|t| t.measure(property).map(|meas| (t, meas)))
                } else {
                    m.table(entity)
                        .and_then(|t| t.measure(property).map(|meas| (t, meas)))
                }
            });
            if let Some((t, meas)) = model_hit {
                FieldExpr::measure(&t.name, &meas.name)
            } else {
                let meas = doc.reports.get(report_index)?.measure(property)?;
                if !entity.is_empty() && !names_eq(&meas.table, entity) {
                    return None;
                }
                FieldExpr::measure(&meas.table, &meas.name)
            }
        }
        _ => return None,
    };
    let is_measure = base.is_measure();
    let canonical = match field {
        FieldExpr::Aggregation { function, .. } => FieldExpr::aggregation(base, *function),
        _ => base,
    };
    Some((canonical, is_measure))
}

/// A plain column bound to a summarizing well becomes its implicit
/// measure at bind time (Power BI Desktop): numeric columns Sum
/// (never Count), text/date columns Count, honouring the column's
/// `summarizeBy`. Measures and already-aggregated fields pass through,
/// as do columns in grouping wells (Legend/Axis/table Columns).
pub fn summarized_field(
    doc: &Document,
    visual_type: &str,
    role: &str,
    field: FieldExpr,
) -> FieldExpr {
    if !well_summarizes_columns(visual_type, role) {
        return field;
    }
    let FieldExpr::Column { entity, property } = &field else {
        return field;
    };
    let Some(column) = doc
        .model
        .as_ref()
        .and_then(|m| m.table(entity))
        .and_then(|t| t.column(property))
    else {
        return field;
    };
    // A grouped column (field parameter display column) binds plain:
    // wrapping it in an aggregation breaks the composite key.
    if !column.group_by_columns().is_empty() {
        return field;
    }
    let function = match &column.summarize_by {
        Some(SummarizeBy::Sum) => AggregationFunction::Sum,
        Some(SummarizeBy::Min) => AggregationFunction::Min,
        Some(SummarizeBy::Max) => AggregationFunction::Max,
        Some(SummarizeBy::Count) => AggregationFunction::CountNonNull,
        Some(SummarizeBy::Average) => AggregationFunction::Avg,
        Some(SummarizeBy::DistinctCount) => AggregationFunction::DistinctCount,
        Some(SummarizeBy::None) => AggregationFunction::CountNonNull,
        _ if column.data_type.is_numeric() => AggregationFunction::Sum,
        _ => AggregationFunction::CountNonNull,
    };
    FieldExpr::aggregation(field, function)
}

/// Builds a projection record for `role` and canonical `field`.
pub fn make_projection(role: impl Into<String>, field: FieldExpr) -> Projection {
    let query_ref = field.query_ref().unwrap_or_default();
    let native_query_ref = field.property().map(str::to_owned);
    Projection {
        role: role.into(),
        field,
        query_ref,
        native_query_ref,
        ..Projection::default()
    }
}

/// Adds `projection` to `role`, enforcing well existence, measure rules,
/// duplicate guards, capacity limits, single-slot replacement, `Series` vs
/// multi-`Y` mutual exclusion, and sort pruning.
pub fn add_projection(
    visual: &mut Visual,
    role: &str,
    projection: Projection,
    index: Option<usize>,
) -> Result<(), CommandError> {
    if visual.kind == VisualKind::Group {
        return Err(CommandError::Rejected(
            "visual groups do not have field wells".into(),
        ));
    }
    let spec = well_spec(&visual.visual_type, role).ok_or_else(|| {
        CommandError::Rejected(format!(
            "visual type '{}' has no '{role}' well",
            visual.visual_type
        ))
    })?;
    if projection.field.is_measure() && !spec.accepts_measures {
        return Err(CommandError::Rejected(format!(
            "the '{}' well takes columns, not measures",
            spec.role
        )));
    }
    let count = visual.projections_for(spec.role).count();
    if spec.max_fields <= 1 {
        if index.is_some_and(|i| i > 0) {
            return Err(CommandError::Rejected(format!(
                "`index` must be 0 for single-field well '{}'",
                spec.role
            )));
        }
        if let Some(pos) = visual.projections.iter().position(|p| p.role == spec.role) {
            visual.projections[pos] = projection;
        } else {
            visual.projections.push(projection);
        }
    } else {
        if !spec.accepts_measures
            && visual
                .projections_for(spec.role)
                .any(|p| p.field == projection.field)
        {
            return Err(CommandError::Rejected(format!(
                "that field is already in the '{}' well",
                spec.role
            )));
        }
        if count >= spec.max_fields {
            return Err(CommandError::Rejected(format!(
                "the '{}' well takes at most {} fields",
                spec.role, spec.max_fields
            )));
        }
        let at = index.unwrap_or(count);
        if at > count {
            return Err(CommandError::Rejected(format!(
                "`index` must be from 0 to {count}"
            )));
        }
        let pos = insert_position(&visual.projections, spec.role, at);
        visual.projections.insert(pos, projection);
    }

    if has_series_y_exclusion(&visual.visual_type) {
        if spec.role == "Series" {
            let mut kept_y = false;
            visual
                .projections
                .retain(|p| p.role != "Y" || !std::mem::replace(&mut kept_y, true));
        } else if spec.role == "Y" && visual.projections_for("Y").count() > 1 {
            visual.projections.retain(|p| p.role != "Series");
        }
    }
    prune_sort(visual);
    Ok(())
}

/// Removes the `index`-th projection from `role`, pruning stale sorts.
pub fn remove_projection(
    visual: &mut Visual,
    role: &str,
    index: usize,
) -> Result<Projection, CommandError> {
    let pos = position_in_role(&visual.projections, role, index).ok_or_else(|| {
        CommandError::Rejected(format!("no field at index {index} in the '{role}' well"))
    })?;
    let removed = visual.projections.remove(pos);
    prune_sort(visual);
    Ok(removed)
}

/// Replaces a projection's field, refreshing the query/native refs the
/// new field implies (an unwrapped aggregation must not keep the
/// `Sum(Sales.Amount)` queryRef of the wrapped field).
pub fn set_projection_field(projection: &mut Projection, field: FieldExpr) {
    let fresh = make_projection(projection.role.clone(), field);
    projection.field = fresh.field;
    projection.query_ref = fresh.query_ref;
    projection.native_query_ref = fresh.native_query_ref;
}

/// Moves `role[index]` into `to_role` (defaulting to `role`) at `to_index`,
/// preserving any sort on the moved field unless well rules evict it.
/// An aggregation moved into a columns-only well (matrix Values → Rows,
/// chart Y → Category) unwraps to its base column: the category is the
/// column itself, and keeping `Sum of Amount` as a row header grouped
/// by the summed value. Summarizing a plain column moved the other way
/// needs the model, so the command layer applies `summarized_field`.
pub fn move_projection(
    visual: &mut Visual,
    role: &str,
    index: usize,
    to_role: Option<&str>,
    to_index: Option<usize>,
) -> Result<(), CommandError> {
    let pos = position_in_role(&visual.projections, role, index).ok_or_else(|| {
        CommandError::Rejected(format!("no field at index {index} in the '{role}' well"))
    })?;
    let mut item = visual.projections.remove(pos);
    let target = to_role.unwrap_or(role);
    if target != role
        && well_spec(&visual.visual_type, target).is_some_and(|w| !w.accepts_measures)
        && let FieldExpr::Aggregation { expr, .. } = &item.field
    {
        let base = (**expr).clone();
        set_projection_field(&mut item, base);
    }
    let saved_sort = std::mem::take(&mut visual.sort);
    target.clone_into(&mut item.role);
    add_projection(visual, target, item, to_index)?;
    visual.sort = saved_sort;
    prune_sort(visual);
    Ok(())
}

/// Changes `visual.visual_type`, remapping fields whose well the new type
/// does not have onto the equivalent well (a table's `Values` become a
/// donut's `Category`/`Y`, as Desktop's gallery conversion does — dropping
/// them left the converted visual empty), then dropping excess fields,
/// conflicting `Series`/multi-`Y` entries, and unprojected sorts.
pub fn change_visual_type(visual: &mut Visual, visual_type: &str) -> Result<(), CommandError> {
    if visual.kind == VisualKind::Group {
        return Err(CommandError::Rejected(
            "cannot change the visualType of a visual group".into(),
        ));
    }
    if visual_type.trim().is_empty() {
        return Err(CommandError::InvalidName(visual_type.to_owned()));
    }
    visual.visual_type = visual_type.to_owned();
    let wells = wells_for_visual_type(visual_type);
    for p in &mut visual.projections {
        // A role that exists on the new type can still be the wrong
        // well for the field kind: a table's plain columns sit in
        // `Values`, which a matrix reads as its measure well — kept
        // there, Region became a value column and the matrix had no
        // rows. Likewise a measure kept in a slicer's `Values` (the
        // role exists) left an invalid slicer that filtered nothing.
        let spec = well_spec(visual_type, &p.role);
        let kind_mismatch = match spec {
            None => true,
            Some(w) if !w.accepts_measures && p.field.is_measure() => true,
            Some(w) if !w.accepts_measures && matches!(p.field, FieldExpr::Aggregation { .. }) => {
                false
            }
            Some(_) => {
                matches!(visual_type, "pivotTable" | "matrix")
                    && p.role == "Values"
                    && matches!(
                        p.field,
                        FieldExpr::Column { .. } | FieldExpr::HierarchyLevel { .. }
                    )
            }
        };
        if kind_mismatch && let Some(role) = remapped_role(wells, &p.field) {
            role.clone_into(&mut p.role);
        }
        // `Sum of Amount` landing in a columns-only well (slicer
        // Field, matrix Rows) is the Amount column itself, whether
        // it kept its role or was remapped there from chart Y.
        if well_spec(visual_type, &p.role).is_some_and(|w| !w.accepts_measures)
            && let FieldExpr::Aggregation { expr, .. } = &p.field
        {
            let base = (**expr).clone();
            set_projection_field(p, base);
        }
    }
    let mut counts: HashMap<&str, usize> = HashMap::new();
    visual.projections.retain(|p| {
        let Some(spec) = well_spec(visual_type, &p.role) else {
            return false;
        };
        // No value well to move to (a slicer): the measure drops
        // instead of staying in a columns-only well.
        if !spec.accepts_measures && p.field.is_measure() {
            return false;
        }
        let n = counts.entry(spec.role).or_insert(0);
        if *n >= spec.max_fields {
            return false;
        }
        *n += 1;
        true
    });
    // Group by well in catalog order (stable within a well): a matrix
    // bound Values-first converted to a table showed the measure
    // column before its row/column dimensions.
    visual.projections.sort_by_key(|p| {
        wells
            .iter()
            .position(|w| w.role == p.role)
            .unwrap_or(usize::MAX)
    });
    if has_series_y_exclusion(visual_type) && visual.projections_for("Series").count() > 0 {
        let mut kept_y = false;
        visual
            .projections
            .retain(|p| p.role != "Y" || !std::mem::replace(&mut kept_y, true));
    }
    prune_sort(visual);
    ensure_slicer_defaults(visual);
    Ok(())
}

/// New/converted slicers match Power BI defaults: Ctrl multi-select
/// with the Select all checkbox. Existing selection objects stay.
pub fn ensure_slicer_defaults(visual: &mut Visual) {
    if !matches!(
        visual.visual_type.as_str(),
        "slicer" | "advancedSlicerVisual" | "listSlicer" | "textSlicer"
    ) {
        return;
    }
    if !visual.objects.is_object() {
        visual.objects = serde_json::json!({});
    }
    let Some(objects) = visual.objects.as_object_mut() else {
        return;
    };
    objects.entry("selection".to_owned()).or_insert_with(|| {
        serde_json::json!([{"properties": {
            "singleSelect": {"expr": {"Literal": {"Value": "true"}}},
            "selectAllCheckboxEnabled": {"expr": {"Literal": {"Value": "true"}}}
        }}])
    });
}

/// The well of the new visual type a field moves to when its old well does
/// not exist there: measures and aggregations go to the value well,
/// columns and hierarchy levels to the category well, each falling back
/// to the other kind of well when the type has only one (a card's
/// `Values`). `None` when the type has no wells at all (a textbox).
fn remapped_role(wells: &[WellSpec], field: &FieldExpr) -> Option<&'static str> {
    const VALUE_ROLES: &[&str] = &["Y", "Values", "Data", "Indicator", "Size", "X"];
    const CATEGORY_ROLES: &[&str] = &[
        "Category",
        "Group",
        "Rows",
        "Series",
        "TrendLine",
        "Details",
        "Columns",
    ];
    let is_value = field.is_measure() || matches!(field, FieldExpr::Aggregation { .. });
    let (first, second) = if is_value {
        (VALUE_ROLES, CATEGORY_ROLES)
    } else {
        (CATEGORY_ROLES, VALUE_ROLES)
    };
    for roles in [first, second] {
        for role in roles {
            if let Some(spec) = wells.iter().find(|w| w.role == *role)
                && (!is_value || spec.accepts_measures)
            {
                return Some(spec.role);
            }
        }
    }
    wells.first().map(|w| w.role)
}

fn position_in_role(projections: &[Projection], role: &str, index: usize) -> Option<usize> {
    projections
        .iter()
        .enumerate()
        .filter(|(_, p)| p.role == role)
        .nth(index)
        .map(|(i, _)| i)
}

fn insert_position(projections: &[Projection], role: &str, role_index: usize) -> usize {
    if let Some(pos) = position_in_role(projections, role, role_index) {
        return pos;
    }
    projections
        .iter()
        .rposition(|p| p.role == role)
        .map_or(projections.len(), |last| last + 1)
}

fn prune_sort(visual: &mut Visual) {
    visual
        .sort
        .retain(|s| visual.projections.iter().any(|p| p.field == s.field));
}
