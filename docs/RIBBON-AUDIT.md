# PowerBIN ribbon audit — 21 Dec 2026

Ali's rule: every ribbon button must respond. Enabled buttons run their command; greyed-out buttons are still clickable and explain honestly why they cannot run (toast) instead of doing nothing. Commands needing Microsoft services (OneLake, Dataverse, Sensitivity/M365, Power Apps/Automate, Q&A, AI visuals) say so and name the offline alternative. Contextual buttons (AI off, no selection, read-only model, refresh running) explain their specific blocker.

Total controls inventoried (all tabs/views, contextual Measure/Column/Table tools excluded as selection-dependent): **105** — 35 fully working in a normal editable report session, 58 honest-explanation, 11 contextual-disabled with click explanation, 1 read-only theme preview. File tab opens the backstage (open/recent/options/about).

Fixed in this pass: Get data (opens file picker/upload), Recent sources (File backstage), Insert → New page, Insert/Home → New visual (menu of 11 visual types added via report.visual.add), Text box (adds textbox visual), and every previously-dead greyed button/menu item now responds with its reason (ribbon + dropdown menus + compacted groups).

| Tab | Group | Button | Status |
|---|---|---|---|
| Home | Clipboard | Paste | Penjelasan jujur (klik) |
| Home | Clipboard | Cut | Penjelasan jujur (klik) |
| Home | Clipboard | Copy | Penjelasan jujur (klik) |
| Home | Clipboard | Format painter | Penjelasan jujur (klik) |
| Home | Data | Get data | Berfungsi |
| Home | Data | Excel workbook | Penjelasan jujur (klik) |
| Home | Data | OneLake catalog | Penjelasan jujur (klik) |
| Home | Data | SQL Server | Penjelasan jujur (klik) |
| Home | Data | Enter data | Berfungsi |
| Home | Data | Dataverse | Penjelasan jujur (klik) |
| Home | Data | Recent sources | Berfungsi |
| Home | Queries | Transform data | Berfungsi |
| Home | Queries | Refresh | Berfungsi |
| Home | Insert | New visual | Berfungsi |
| Home | Insert | Text box | Berfungsi |
| Home | Insert | More visuals | Penjelasan jujur (klik) |
| Home | Calculations | New measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Home | Calculations | Quick measure | Penjelasan jujur (klik) |
| Home | Style | Animated | Berfungsi |
| Home | Style | Fidelity | Berfungsi |
| Home | AI | Suggest a measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Home | AI | Explain measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Home | AI | AI options | Berfungsi |
| Home | Sensitivity | Sensitivity | Penjelasan jujur (klik) |
| Home | Share | Publish | Penjelasan jujur (klik) |
| Insert | Pages | New page | Berfungsi |
| Insert | Visuals | New visual | Berfungsi |
| Insert | Visuals | More visuals | Penjelasan jujur (klik) |
| Insert | AI visuals | Key influencers | Penjelasan jujur (klik) |
| Insert | AI visuals | Decomposition tree | Penjelasan jujur (klik) |
| Insert | AI visuals | Q&A | Penjelasan jujur (klik) |
| Insert | AI visuals | Narrative | Penjelasan jujur (klik) |
| Insert | Power Platform | Paginated report | Penjelasan jujur (klik) |
| Insert | Power Platform | Power Apps | Penjelasan jujur (klik) |
| Insert | Power Platform | Power Automate | Penjelasan jujur (klik) |
| Insert | Elements | Text box | Berfungsi |
| Insert | Elements | Buttons | Penjelasan jujur (klik) |
| Insert | Elements | Shapes | Penjelasan jujur (klik) |
| Insert | Elements | Image | Penjelasan jujur (klik) |
| Insert | Sparklines | Add | Penjelasan jujur (klik) |
| Modeling | Relationships | Manage relationships | Berfungsi |
| Modeling | Calculations | New measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Modeling | Calculations | Quick measure | Penjelasan jujur (klik) |
| Modeling | Calculations | New column | Nonaktif kontekstual — klik menjelaskan alasannya |
| Modeling | Calculations | New table | Berfungsi |
| Modeling | Calculations | Calculation group | Berfungsi |
| Modeling | AI | Suggest a measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Modeling | AI | Explain measure | Nonaktif kontekstual — klik menjelaskan alasannya |
| Modeling | AI | AI options | Berfungsi |
| Modeling | Parameters | New parameter | Berfungsi |
| Modeling | Page refresh | Change detection | Penjelasan jujur (klik) |
| Modeling | Security | Manage roles | Berfungsi |
| Modeling | Security | View as | Nonaktif kontekstual — klik menjelaskan alasannya |
| Modeling | Security | Perspectives | Berfungsi |
| Modeling | Security | Translations | Berfungsi |
| Modeling | Q&A | Q&A setup | Penjelasan jujur (klik) |
| Modeling | Q&A | Language | Penjelasan jujur (klik) |
| Modeling | Q&A | Linguistic schema | Penjelasan jujur (klik) |
| Design | Themes | Theme gallery (preview) | Read-only: tema aktif ditandai |
| Design | Themes | Theme gallery | Penjelasan jujur (klik) |
| Design | Themes | Customize theme | Penjelasan jujur (klik) |
| Design | Themes | Download theme | Penjelasan jujur (klik) |
| Design | Themes | Import theme | Penjelasan jujur (klik) |
| Design | Customize page | Page size | Penjelasan jujur (klik) |
| Design | Customize page | Page background | Penjelasan jujur (klik) |
| Design | Customize page | Wallpaper | Penjelasan jujur (klik) |
| Design | Help | How to create a theme | Penjelasan jujur (klik) |
| View | Scale to fit | Page view | Berfungsi |
| View | Mobile | Mobile layout | Penjelasan jujur (klik) |
| View | Page options | Gridlines | Penjelasan jujur (klik) |
| View | Page options | Snap to grid | Penjelasan jujur (klik) |
| View | Page options | Lock objects | Penjelasan jujur (klik) |
| View | Show panes | Filters | Berfungsi |
| View | Show panes | Bookmarks | Berfungsi |
| View | Show panes | Selection | Berfungsi |
| View | Show panes | Performance analyzer | Penjelasan jujur (klik) |
| View | Show panes | Sync slicers | Nonaktif kontekstual — klik menjelaskan alasannya |
| View | PowerBIN | Properties | Berfungsi |
| View | PowerBIN | Reset to default | Nonaktif kontekstual — klik menjelaskan alasannya |
| View | PowerBIN | Outline | Berfungsi |
| Optimize | Queries | Pause visuals | Penjelasan jujur (klik) |
| Optimize | Queries | Refresh visuals | Penjelasan jujur (klik) |
| Optimize | Report | Optimization presets | Penjelasan jujur (klik) |
| Optimize | Review | Performance analyzer | Penjelasan jujur (klik) |
| Optimize | Apply | Apply all slicers button | Penjelasan jujur (klik) |
| Help | Help | Guided learning | Penjelasan jujur (klik) |
| Help | Help | Documentation | Penjelasan jujur (klik) |
| Help | Help | Training videos | Penjelasan jujur (klik) |
| Help | Help | Support | Penjelasan jujur (klik) |
| Help | Help | About | Berfungsi |
| Help | Community | Blog | Penjelasan jujur (klik) |
| Help | Community | Community | Penjelasan jujur (klik) |
| Help | Community | Submit an idea | Penjelasan jujur (klik) |
| Home | Relationships | Manage relationships | Berfungsi |
| Home | Calculations | Calculation group | Berfungsi |
| Home | Security | Manage roles | Berfungsi |
| Home | Security | View as | Nonaktif kontekstual — klik menjelaskan alasannya |
| Home | Security | Perspectives | Berfungsi |
| Home | Security | Translations | Berfungsi |
| Home | Editing | Format | Penjelasan jujur (klik) |
| Home | Editing | Comment | Berfungsi |
| Home | Editing | Uncomment | Berfungsi |
| Home | Editing | Find | Penjelasan jujur (klik) |
| Home | Editing | Replace | Penjelasan jujur (klik) |
| Home | Editing | Command palette | Penjelasan jujur (klik) |

Contextual tabs (Measure tools, Column tools, Table tools) appear on selection; their fields/buttons are wired to model edits or read-only with the reason as tooltip, covered by the same click-explanation mechanism and the ribbon test (`app/tests/ribbon.test.ts`: every enabled button has a handler/menu, every disabled one has an explanation, all views).
