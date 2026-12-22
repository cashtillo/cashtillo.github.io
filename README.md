# Tool Boxes

In-store tools, served at https://cashtillo.github.io/

| Folder | Tool |
| --- | --- |
| `/` | Tool Boxes home page |
| `bidroom/` | Bidroom estimating tool |
| `bidroom/bidroom-template.xlsx` | Bidroom template spreadsheet (moved from the Nardsulator repo) |
| `quote/` | Quote calculator (tax 10.25%, 11% rebate) |
| `roofing/` | Roofing material calculator |
| `siding/` | Siding material calculator |
| `decking/` | TimberTech decking, railing and fastener catalog (cost is encrypted, retail is public) |
| `rays-list/` | Ray's List clearance tracker |
| `assets/toolbox.css` | The navigation bar shared by every tool |

Each tool is one `index.html` in its own folder. To add a tool, make a folder, copy the `tb-nav` bar from any tool, and add a card on the home page.

The old addresses (`bidroom.html`, `calculator.html`, `roofing.html`, `siding.html`, `/Clearancelist/`) forward to the new folders, so saved bookmarks still work. Saved estimates and Ray's List uploads stay put, because every tool is still on cashtillo.github.io.
