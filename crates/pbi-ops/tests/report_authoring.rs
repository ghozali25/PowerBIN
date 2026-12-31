//! Strict TDD tests for the `report.visual.*` and `report.page.*` registry commands.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

mod common;

use common::{Runner, mini_pbip, tmp_dir};
use pbi_ops::OpErrorCode;
use serde_json::json;

#[tokio::test]
async fn report_authoring_commands_execute_undo_redo_and_save() {
    let dir = tmp_dir("ops-report-authoring-");
    let pbip = mini_pbip(dir.path());
    let runner = Runner::new();
    let doc_id = runner.open(json!({ "path": pbip.to_string_lossy() })).await;

    // 1. Inspect visual wells without a document error.
    let wells = runner
        .run(
            "report.visual.wells",
            json!({ "visualType": "clusteredColumnChart" }),
        )
        .await;
    assert_eq!(wells["hasSeriesYExclusion"], true);
    let roles: Vec<&str> = wells["wells"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["role"].as_str().unwrap())
        .collect();
    assert_eq!(roles, vec!["Category", "Series", "Y", "Tooltips"]);

    // 2. Add page (auto-named cleanly) & rename it.
    let added_page = runner
        .run("report.page.add", json!({ "docId": doc_id }))
        .await;
    let page_name = added_page["page"].as_str().unwrap().to_owned();
    assert_eq!(added_page["displayName"], "Page 1");

    let renamed = runner
        .run(
            "report.page.rename",
            json!({ "docId": doc_id, "page": page_name, "displayName": "Summary View" }),
        )
        .await;
    assert_eq!(renamed["displayName"], "Summary View");

    // 3. Add a chart visual and bind fields.
    let added_visual = runner
        .run(
            "report.visual.add",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visualType": "clusteredColumnChart",
                "x": 32,
                "y": 48,
                "width": 440,
                "height": 280
            }),
        )
        .await;
    let visual = added_visual["visual"].as_str().unwrap().to_owned();

    runner
        .run(
            "report.visual.addField",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "role": "Category",
                "field": "Sales[Region]"
            }),
        )
        .await;
    // Measure rejected on Category.
    let err = runner
        .try_run(
            "report.visual.addField",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "role": "Category",
                "field": "[Total]"
            }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams);

    let bound = runner
        .run(
            "report.visual.addField",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "role": "Y",
                "field": "[Total]"
            }),
        )
        .await;
    assert_eq!(bound["fields"].as_array().unwrap().len(), 2);

    // 4. Move/changeType/removeField.
    let moved = runner
        .run(
            "report.visual.moveField",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "role": "Category",
                "index": 0,
                "toRole": "Series"
            }),
        )
        .await;
    assert_eq!(moved["fields"][1]["role"], "Series");

    let changed = runner
        .run(
            "report.visual.changeType",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "visualType": "pieChart"
            }),
        )
        .await;
    // Pie chart has no Series well: the legend column remaps to Category
    // (as Desktop's gallery conversion does) and Y survives.
    assert_eq!(changed["fields"].as_array().unwrap().len(), 2);
    assert_eq!(changed["fields"][0]["role"], "Category");
    assert_eq!(changed["fields"][1]["role"], "Y");

    let removed = runner
        .run(
            "report.visual.removeField",
            json!({
                "docId": doc_id,
                "page": page_name,
                "visual": visual,
                "role": "Y",
                "index": 0
            }),
        )
        .await;
    assert_eq!(removed["fields"].as_array().unwrap().len(), 1);
    assert_eq!(removed["fields"][0]["role"], "Category");

    // 5. Save in place, reopen cleanly, undo delete visual/page.
    let saved = runner.run("doc.save", json!({ "docId": doc_id })).await;
    assert!(
        saved["written"]
            .as_array()
            .unwrap()
            .iter()
            .any(|p| p.as_str().unwrap().contains(&visual))
    );

    runner
        .run(
            "report.visual.delete",
            json!({ "docId": doc_id, "page": page_name, "visual": visual }),
        )
        .await;
    runner
        .run(
            "report.page.delete",
            json!({ "docId": doc_id, "page": page_name }),
        )
        .await;

    // Cannot delete the last remaining page when only one is left after deleting others.
    runner
        .run(
            "report.page.delete",
            json!({ "docId": doc_id, "page": "Details" }),
        )
        .await;
    let last_err = runner
        .try_run(
            "report.page.delete",
            json!({ "docId": doc_id, "page": "Overview" }),
        )
        .await
        .unwrap_err();
    assert_eq!(last_err.code, OpErrorCode::InvalidParams);

    // Undo deletes cleanly.
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    let pages = runner.run("report.pages", json!({ "docId": doc_id })).await;
    assert_eq!(pages["pages"].as_array().unwrap().len(), 3);

    // Page and visual names become folder names on save: unsafe ones are refused.
    for (id, params) in [
        (
            "report.visual.add",
            json!({ "docId": doc_id, "page": "Overview", "visualType": "card", "name": "../evil" }),
        ),
        ("report.page.add", json!({ "docId": doc_id, "name": "a/b" })),
    ] {
        let err = runner.try_run(id, params).await.unwrap_err();
        assert_eq!(err.code, OpErrorCode::InvalidParams, "{id}");
    }
}

#[tokio::test]
async fn resize_from_the_top_left_is_one_undo_step() {
    let dir = tmp_dir("ops-report-resize-");
    let pbip = mini_pbip(dir.path());
    let runner = Runner::new();
    let doc_id = runner.open(json!({ "path": pbip.to_string_lossy() })).await;
    let position = |visuals: &serde_json::Value| {
        let v = visuals["visuals"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["name"] == "total")
            .unwrap();
        let p = &v["position"];
        (
            p["x"].clone(),
            p["y"].clone(),
            p["width"].clone(),
            p["height"].clone(),
        )
    };
    let query = json!({ "docId": doc_id, "page": "Overview" });
    let before = position(&runner.run("report.visuals", query.clone()).await);

    let resized = runner
        .run(
            "report.visual.resize",
            json!({ "docId": doc_id, "page": "Overview", "visual": "total",
                    "x": 4, "y": 6, "width": 210, "height": 120 }),
        )
        .await;
    assert_eq!(resized["changed"], true);
    let after = position(&runner.run("report.visuals", query.clone()).await);
    assert_eq!(after, (json!(4.0), json!(6.0), json!(210.0), json!(120.0)));

    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    assert_eq!(position(&runner.run("report.visuals", query).await), before);
}

/// Ribbon wave: Clipboard (duplicate), Format painter (copyFormat), Sync slicers
/// (setSyncGroup), Design page size/background (page.update) and Insert
/// shapes/buttons/images (visual.add with objects).
#[tokio::test]
async fn ribbon_wave_commands_work_and_undo() {
    let dir = tmp_dir("ops-ribbon-wave-");
    let pbip = mini_pbip(dir.path());
    let runner = Runner::new();
    let doc_id = runner.open(json!({ "path": pbip.to_string_lossy() })).await;
    let visuals = |page: &'static str| {
        let runner = &runner;
        let doc_id = doc_id.clone();
        async move {
            runner
                .run("report.visuals", json!({ "docId": doc_id, "page": page }))
                .await["visuals"]
                .as_array()
                .unwrap()
                .clone()
        }
    };

    // Insert a shape with objects (tileShape) — the shape kind round-trips.
    let shape = runner
        .run(
            "report.visual.add",
            json!({ "docId": doc_id, "page": "Overview", "visualType": "basicShape",
                    "x": 0, "y": 0, "width": 120, "height": 80,
                    "objects": { "shape": [{ "properties": {
                        "tileShape": { "expr": { "Literal": { "Value": "'oval'" } } }
                    } }] } }),
        )
        .await;
    assert_eq!(shape["visualType"], "basicShape");
    let shape_name = shape["visual"].as_str().unwrap().to_owned();

    // Copy + Paste: duplicate the card; fields come along, position offsets.
    let dup = runner
        .run(
            "report.visual.duplicate",
            json!({ "docId": doc_id, "page": "Overview", "visual": "total" }),
        )
        .await;
    assert_eq!(dup["visualType"], "cardVisual");
    assert_eq!(dup["fields"].as_array().unwrap().len(), 1);
    let dup_name = dup["visual"].as_str().unwrap().to_owned();
    assert_ne!(dup_name, "total");
    let page_visuals = visuals("Overview").await;
    let dup_v = page_visuals.iter().find(|v| v["name"] == dup_name).unwrap();
    assert_eq!(dup_v["position"]["x"], 34.0);
    assert_eq!(dup_v["position"]["y"], 84.0);

    // Paste onto another page (Cut + Paste moves the same way, then deletes).
    let pasted = runner
        .run(
            "report.visual.duplicate",
            json!({ "docId": doc_id, "page": "Overview", "visual": "total",
                    "targetPage": "Details", "x": 5, "y": 6 }),
        )
        .await;
    assert_eq!(pasted["page"], "details");

    // Format painter: the shape's formatting lands on the duplicate card.
    let painted = runner
        .run(
            "report.visual.copyFormat",
            json!({ "docId": doc_id, "page": "Overview",
                    "source": shape_name, "target": dup_name }),
        )
        .await;
    assert_eq!(painted["changed"], true);
    let err = runner
        .try_run(
            "report.visual.copyFormat",
            json!({ "docId": doc_id, "page": "Overview",
                    "source": dup_name, "target": dup_name }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams);

    // Sync slicers: a second Region slicer on Details joins the group.
    let slicer2 = runner
        .run(
            "report.visual.add",
            json!({ "docId": doc_id, "page": "Details", "visualType": "slicer",
                    "x": 320, "y": 10, "width": 190, "height": 90 }),
        )
        .await;
    let slicer2_name = slicer2["visual"].as_str().unwrap().to_owned();
    runner
        .run(
            "report.visual.addField",
            json!({ "docId": doc_id, "page": "Details", "visual": slicer2_name,
                    "role": "Values", "field": "Sales[Region]" }),
        )
        .await;
    let synced = runner
        .run(
            "report.visual.setSyncGroup",
            json!({ "docId": doc_id, "page": "Overview", "visual": "region",
                    "enabled": true }),
        )
        .await;
    assert_eq!(synced["synced"], 2);
    assert_eq!(synced["groupName"], "Sales[Region]");
    let unsynced = runner
        .run(
            "report.visual.setSyncGroup",
            json!({ "docId": doc_id, "page": "Overview", "visual": "region",
                    "enabled": false }),
        )
        .await;
    assert_eq!(unsynced["synced"], 0);
    // A non-slicer cannot sync.
    let err = runner
        .try_run(
            "report.visual.setSyncGroup",
            json!({ "docId": doc_id, "page": "Overview", "visual": "total",
                    "enabled": true }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams);

    // Page size + background + wallpaper, then undo restores the size.
    let updated = runner
        .run(
            "report.page.update",
            json!({ "docId": doc_id, "page": "Overview", "width": 1280,
                    "height": 720, "backgroundColor": "#F7F5EF",
                    "wallpaperColor": "#E8E2D4" }),
        )
        .await;
    assert_eq!(updated["width"], 1280.0);
    let pages = runner.run("report.pages", json!({ "docId": doc_id })).await;
    let overview = pages["pages"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "overview")
        .unwrap();
    assert_eq!(overview["width"], 1280.0);
    let err = runner
        .try_run(
            "report.page.update",
            json!({ "docId": doc_id, "page": "Overview",
                    "backgroundColor": "red" }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams);
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    let pages = runner.run("report.pages", json!({ "docId": doc_id })).await;
    let overview = pages["pages"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["name"] == "overview")
        .unwrap();
    assert_eq!(overview["width"], 640.0);
}

#[tokio::test]
async fn report_filter_add_scopes_duplicate_and_undo() {
    let dir = tmp_dir("ops-report-filter-add-");
    let pbip = mini_pbip(dir.path());
    let runner = Runner::new();
    let doc_id = runner.open(json!({ "path": pbip.to_string_lossy() })).await;
    let added = runner
        .run(
            "report.filter.add",
            json!({ "docId": doc_id, "page": "Overview", "scope": "page",
                    "field": "Sales[Region]" }),
        )
        .await;
    assert_eq!(added["scope"], "page");
    // An (All) card has no condition, so report.filters (effective
    // filters) stays empty; the duplicate check proves the card exists.
    let err = runner
        .try_run(
            "report.filter.add",
            json!({ "docId": doc_id, "page": "Overview", "scope": "page",
                    "field": "Sales[Region]" }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams);
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    // After undo the same add succeeds again.
    runner
        .run(
            "report.filter.add",
            json!({ "docId": doc_id, "page": "Overview", "scope": "page",
                    "field": "Sales[Region]" }),
        )
        .await;
    // Auto-save after adding the page filter writes it (this used to fail
    // with an internal "cannot write" message), and the card is still
    // there after reopening the project.
    let saved = runner.run("doc.save", json!({ "docId": doc_id })).await;
    assert_eq!(saved["dirty"], false, "{saved}");
    let fresh = Runner::new();
    let reopened = fresh.open(json!({ "path": pbip.to_string_lossy() })).await;
    let err = fresh
        .try_run(
            "report.filter.add",
            json!({ "docId": reopened, "page": "Overview", "scope": "page",
                    "field": "Sales[Region]" }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams, "{}", err.message);
}

#[tokio::test]
async fn report_filter_set_modes_scope_isolation_undo_and_clear() {
    let dir = tmp_dir("ops-report-filter-modes-");
    let pbip = mini_pbip(dir.path());
    let runner = Runner::new();
    let doc_id = runner.open(json!({ "path": pbip.to_string_lossy() })).await;
    // Same card name at report and page scope, plus a numeric card.
    for (scope, field) in [
        ("page", "Sales[Region]"),
        ("report", "Sales[Region]"),
        ("page", "Sales[Amount]"),
    ] {
        runner
            .run(
                "report.filter.add",
                json!({ "docId": doc_id, "page": "Overview", "scope": scope, "field": field }),
            )
            .await;
    }
    let set = |scope: &str, filter: &str, extra: serde_json::Value| {
        let mut params =
            json!({ "docId": doc_id, "page": "Overview", "scope": scope, "filter": filter });
        params
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        params
    };
    // Categorical at page scope must not touch the report card of the
    // same name, and vice versa.
    runner
        .run(
            "report.filter.set",
            set("page", "Region", json!({ "values": ["West"] })),
        )
        .await;
    runner
        .run(
            "report.filter.set",
            set("report", "Region", json!({ "values": ["East"] })),
        )
        .await;
    let report_only = runner
        .run("report.filters", json!({ "docId": doc_id }))
        .await;
    assert_eq!(
        report_only["filters"]["filters"][0]["values"],
        json!(["East"]),
        "{report_only}"
    );
    let with_page = runner
        .run(
            "report.filters",
            json!({ "docId": doc_id, "page": "Overview" }),
        )
        .await;
    let values: Vec<&str> = with_page["filters"]["filters"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|f| f["values"].as_array().unwrap().iter())
        .filter_map(|v| v.as_str())
        .collect();
    assert!(
        values.contains(&"West") && values.contains(&"East"),
        "{with_page}"
    );

    // Advanced (text operators, two conditions) replaces the page card.
    runner
        .run(
            "report.filter.set",
            set(
                "page",
                "Region",
                json!({ "mode": "advanced", "operator": "contains", "value": "est",
                        "logic": "or", "operator2": "is", "value2": "North" }),
            ),
        )
        .await;
    // Operators are validated against the field type.
    for (filter, extra) in [
        (
            "Region",
            json!({ "mode": "advanced", "operator": "gt", "value": "3" }),
        ),
        (
            "Amount",
            json!({ "mode": "advanced", "operator": "contains", "value": "3" }),
        ),
        (
            "Region",
            json!({ "mode": "between", "lower": "A", "upper": "Z" }),
        ),
        (
            "Amount",
            json!({ "mode": "between", "lower": "20", "upper": "10" }),
        ),
        (
            "Amount",
            json!({ "mode": "relative", "anchor": "last", "duration": 3, "period": "months" }),
        ),
        ("Amount", json!({ "mode": "nope" })),
    ] {
        let err = runner
            .try_run("report.filter.set", set("page", filter, extra))
            .await
            .unwrap_err();
        assert_eq!(err.code, OpErrorCode::InvalidParams, "{}", err.message);
    }
    // Between on the numeric card, then undo brings back (All).
    runner
        .run(
            "report.filter.set",
            set(
                "page",
                "Amount",
                json!({ "mode": "between", "lower": "10", "upper": "20" }),
            ),
        )
        .await;
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    runner
        .run(
            "report.filter.set",
            set(
                "page",
                "Amount",
                json!({ "mode": "advanced", "operator": "gte", "value": "10",
                                        "logic": "and", "operator2": "lte", "value2": "20" }),
            ),
        )
        .await;
    // Clear only the page Region card; the report card keeps East.
    runner
        .run(
            "report.filter.clear",
            json!({ "docId": doc_id, "page": "Overview", "scope": "page", "filter": "Region" }),
        )
        .await;
    let report_only = runner
        .run("report.filters", json!({ "docId": doc_id }))
        .await;
    assert_eq!(
        report_only["filters"]["filters"][0]["values"],
        json!(["East"]),
        "{report_only}"
    );
    // The saved file carries the Advanced card type and condition.
    runner.run("doc.save", json!({ "docId": doc_id })).await;
    let mut saved = String::new();
    for entry in walkdir(dir.path()) {
        if entry.extension().is_some_and(|e| e == "json") {
            saved.push_str(&std::fs::read_to_string(&entry).unwrap_or_default());
        }
    }
    assert!(
        saved.contains("\"Advanced\""),
        "card type not saved as Advanced"
    );
    assert!(
        saved.contains("Comparison"),
        "advanced condition not saved: {saved:.200}"
    );
}

fn walkdir(root: &std::path::Path) -> Vec<std::path::PathBuf> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else {
                    out.push(path);
                }
            }
        }
    }
    out
}

#[tokio::test]
async fn report_filter_set_relative_date_card() {
    let Some(pbip) = common::fixture(common::PBIP) else {
        println!("SKIP: {} missing", common::PBIP);
        return;
    };
    let blob_map = common::fixture(common::BLOB_MAP).unwrap();
    let runner = Runner::new();
    let doc_id = runner
        .open(json!({ "path": pbip, "blobMap": blob_map, "now": "2026-01-15T09:30:00Z" }))
        .await;
    runner
        .run(
            "report.filter.add",
            json!({ "docId": doc_id, "report": "Overview", "page": "Executive Summary", "scope": "page", "field": "Date[Date]" }),
        )
        .await;
    runner
        .run(
            "report.filter.set",
            json!({ "docId": doc_id, "report": "Overview", "page": "Executive Summary", "scope": "page", "filter": "Date",
                    "mode": "relative", "anchor": "last", "duration": 3,
                    "period": "calendarMonths" }),
        )
        .await;
    // The relative card applies on render (no unsupported warning) and
    // undo/clear return it to (All) without touching other cards.
    let page = runner
        .run(
            "canvas.render",
            json!({ "docId": doc_id, "report": "Overview", "page": "Executive Summary" }),
        )
        .await;
    assert!(
        !page["warnings"].to_string().contains("RelativeDate"),
        "{}",
        page["warnings"]
    );
    let err = runner
        .try_run(
            "report.filter.set",
            json!({ "docId": doc_id, "report": "Overview", "page": "Executive Summary", "scope": "page", "filter": "Date",
                    "mode": "relative", "anchor": "last", "duration": 0, "period": "days" }),
        )
        .await
        .unwrap_err();
    assert_eq!(err.code, OpErrorCode::InvalidParams, "{}", err.message);
    runner.run("doc.undo", json!({ "docId": doc_id })).await;
    runner
        .run(
            "report.filter.clear",
            json!({ "docId": doc_id, "report": "Overview", "page": "Executive Summary", "scope": "page", "filter": "Date" }),
        )
        .await;
}
