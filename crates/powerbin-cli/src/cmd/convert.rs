//! `powerbin convert`: writes an input as a PBIP project (TMDL + PBIR) or a
//! PBIT template.

use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context as _, anyhow, bail};
use pbi_core::{OpenedDocument, SaveOptions, export_pbit, save_as_pbip};
use pbi_model::{Severity, names_eq};
use pbi_session::{RefreshOptions, RefreshSource, Session, SessionOptions};

use crate::common::{Context, ReadArgs, Status, open_document};
use crate::data::runtime;

#[derive(Debug, Clone, Copy, PartialEq, Eq, clap::ValueEnum)]
pub enum Target {
    /// PBIP project folder: `.pbip`, `*.SemanticModel` (TMDL) and
    /// `*.Report` (PBIR) folders.
    Pbip,
    /// PBIT template file: model schema and one report, no data.
    Pbit,
}

#[derive(Debug, clap::Args)]
pub struct ConvertArgs {
    /// File or folder to convert.
    pub path: PathBuf,
    /// Output format.
    #[arg(long, value_enum)]
    pub to: Target,
    /// Output folder (--to pbip) or file (--to pbit).
    #[arg(long, short)]
    pub out: PathBuf,
    /// Write into a non-empty output folder (files with the same paths are
    /// replaced) or overwrite an existing output file.
    #[arg(long)]
    pub force: bool,
    /// --to pbit: name of the report to include (a PBIT holds one report;
    /// default: the first).
    #[arg(long, value_name = "NAME")]
    pub report: Option<String>,
    #[command(flatten)]
    pub read: ReadArgs,
}

pub fn run(args: &ConvertArgs, ctx: &Context) -> anyhow::Result<Status> {
    if args.report.is_some() && args.to != Target::Pbit {
        bail!("--report only applies to --to pbit");
    }
    check_output(&args.out, args.to, args.force)?;
    let out = &args.out;
    if args.to == Target::Pbip {
        // A PBIP project has no embedded data: converting a PBIX by
        // writing the model alone left every File.Contents table empty
        // on reload. Load the data first (embedded storage, the local
        // cache, else the queries) and store the rows that would not
        // reload as static tables in the project; when they cannot be
        // stored the conversion is refused and nothing is written.
        let session = Session::open(
            &args.path,
            SessionOptions {
                open: args.read.open_options(),
                ..SessionOptions::default()
            },
        )
        .map_err(|e| anyhow!(e).context(format!("cannot open {}", args.path.display())))?;
        let rt = runtime()?;
        rt.block_on(session.refresh(RefreshOptions::all().with_source(RefreshSource::Auto)))
            .map_err(|e| anyhow!(e).context("loading the data to convert failed"))?;
        let (opened, materialized) = session
            .edited_opened_for_pbip()
            .map_err(|e| anyhow!(e).context("cannot convert without losing data"))?;
        save_as_pbip(
            &opened,
            out,
            &SaveOptions {
                overwrite: args.force,
            },
        )
        .map_err(|e| anyhow!(e).context(format!("cannot write {}", out.display())))?;
        if !materialized.is_empty() {
            ctx.warn(format!(
                "the loaded rows of {} were stored in the project as static tables, because their source queries cannot run here; reloading the project shows the same rows",
                materialized
                    .iter()
                    .map(|t| format!("'{t}'"))
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
        }
        ctx.note(format!("wrote PBIP project to {}", out.display()));
        report_diagnostics(&opened, ctx);
        return Ok(Status::of(&opened.document));
    }
    let mut opened = open_document(&args.path, &args.read.open_options())?;
    select_report(&mut opened, args.report.as_deref(), ctx)?;
    if let Some(parent) = out.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(parent)
            .with_context(|| format!("cannot create {}", parent.display()))?;
    }
    export_pbit(&opened, out)
        .map_err(|e| anyhow!(e).context(format!("cannot write {}", out.display())))?;
    ctx.note(format!("wrote PBIT to {}", out.display()));
    report_diagnostics(&opened, ctx);
    Ok(Status::of(&opened.document))
}

fn report_diagnostics(opened: &OpenedDocument, ctx: &Context) {
    for d in &opened.document.diagnostics {
        let origin = d
            .origin
            .as_ref()
            .map(|o| format!(" ({o})"))
            .unwrap_or_default();
        match d.severity {
            Severity::Error => ctx.note(format!("error: {} {}{origin}", d.code, d.message)),
            Severity::Warning => ctx.warn(format!("{} {}{origin}", d.code, d.message)),
            Severity::Info => {}
        }
    }
}

/// Refuses to replace existing, non-empty outputs unless `force`.
fn check_output(out: &Path, to: Target, force: bool) -> anyhow::Result<()> {
    let Ok(meta) = out.metadata() else {
        return Ok(());
    };
    match to {
        Target::Pbip => {
            if !meta.is_dir() {
                bail!("{} exists and is not a folder", out.display());
            }
            let mut entries =
                fs::read_dir(out).with_context(|| format!("cannot read {}", out.display()))?;
            if entries.next().is_some() && !force {
                bail!(
                    "{} is not empty; use --force to write into it",
                    out.display()
                );
            }
        }
        Target::Pbit => {
            if meta.is_dir() {
                bail!("{} is a folder; --to pbit writes a file", out.display());
            }
            if meta.len() > 0 && !force {
                bail!(
                    "{} already exists; use --force to overwrite it",
                    out.display()
                );
            }
        }
    }
    Ok(())
}

/// Moves the requested report first: a PBIT holds the first report only.
fn select_report(
    opened: &mut OpenedDocument,
    name: Option<&str>,
    ctx: &Context,
) -> anyhow::Result<()> {
    let reports = &opened.document.reports;
    if reports.len() != opened.report_sources.len() {
        bail!("internal error: reports and report sources are not aligned");
    }
    let names = || {
        reports
            .iter()
            .map(|r| format!("'{}'", r.name))
            .collect::<Vec<_>>()
            .join(", ")
    };
    let index = match name {
        Some(name) => reports
            .iter()
            .position(|r| names_eq(&r.name, name))
            .ok_or_else(|| anyhow!("no report named '{name}'; reports: {}", names()))?,
        None => {
            if reports.len() > 1 {
                ctx.warn(format!(
                    "a PBIT holds one report; writing '{}' (choose with --report; reports: {})",
                    reports[0].name,
                    names()
                ));
            }
            0
        }
    };
    if index > 0 {
        let report = opened.document.reports.remove(index);
        opened.document.reports.insert(0, report);
        let source = opened.report_sources.remove(index);
        opened.report_sources.insert(0, source);
    }
    Ok(())
}
