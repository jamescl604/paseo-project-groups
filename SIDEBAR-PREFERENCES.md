# Sidebar preferences

This branch builds on [Project Groups 1.8.0](https://github.com/topar12/paseo-project-groups/tree/eb2c9e78d97ef9ed647017b40f45ba873a112292). Search follows the behavior described by [Sidebar Plus](https://github.com/finly/paseo-sidebar-plus) and is implemented here using Paseo queries.

## Using the sidebar

- Open the header dropdown to switch between **By project**, **By relation** and **By host**. The current view is saved per device. The folder-plus button creates a group.
- On desktop and web, **+** beside **No project** opens Paseo’s native chat form without a project. In a combined section it prefers the active host if available, then the first online host represented there. This uses Paseo 0.22’s internal new workspace route.
- Search matches workspace names, titles, branches, labels, project names and hosts in all three views. Clear the field to restore your folds.
- Under **Project Groups Plus → Appearance**, turn search off, name the default group (initially **Other**) or change **Sidebar view**. These preferences are per device. The default group automatically collects projects with no assignment.
- **Display → View** mirrors the header dropdown. Choose **By host** for a host heading above each tree. Where supported, the View menu also offers a shortcut to Paseo’s default sidebar.
- **Grouping** controls what appears within By project or each host. **Project** keeps your custom groups and nesting, **Status** collects workspaces by activity, and **None** lists workspaces directly. By relation always follows agent relationships. Creating a group returns to Project grouping and clears active filters and search.
- In **Status**, each heading shows a theme color, symbol and visible workspace count. Workspace titles use full contrast. With **Show → Project** enabled, project details use your project colors and icons.
- **Host**, **Project** and **Labels** filter the sidebar. Multiple choices within one filter match any selection. Across filters, rows must match each filter and the search text. **Clear filters** restores the full selection.
- Select the palette beside a host heading or in **Display → Host** to set its color. The host name and server icon share the color across views. **Reset** restores the theme accent. Turning off **Show icons** hides the server icon and keeps the colored name.
- **Show → Host** places the host below workspace titles when projects span multiple machines. By host already identifies the machine in its heading. **Show → Project** controls project names on workspace rows.
- The available labels come from workspace data. Other plugins’ native sidebar badges and their Show switches are unavailable in this custom view.
- **Pinned** shows native Paseo pins across all views, newest first. Use the workspace menu to pin or unpin, and Appearance → Workspaces → Pinned section to hide the section. By relation keeps linked agents in their trees.
- In **By host**, a project nested under a parent on another host appears on its own host. Switching back restores the original nesting. Groups are shared across hosts, including their names, colors and fold state.
- Right-click a project or workspace on desktop to open the plugin’s action dialog. The [sidebar SDK](https://paseo.sh/docs/plugins/sidebar-views.md) does not expose the built-in project and workspace menus. The existing action buttons remain available.
- In a workspace’s **⋯** menu, **Open in file manager** asks the plugin host’s desktop to open that workspace’s folder, including a linked worktree. If you are connected remotely, the window appears on the host. Other hosts and machines without a desktop can still use **Copy path**.
- Open **Change icon and color** for a group, project or workspace. Choose **Icon color** or **Name color**, then select a swatch, enter six hex digits, open **Color wheel** or select **Match theme**. The latter follows the active accent. **Same as icon** re-links the name. Emoji retain their own colors.
- In **Appearance → Colors**, set defaults for hosts, groups, projects and workspaces, and override the colors used for status headings and dots. Choosing **Default color** returns that picker to its theme fallback. An item with its own **Change icon and color** choice still overrides these defaults.

## Updating from upstream

Keep main aligned with upstream. Work on sidebar-preferences. With a clean checkout, run the following from the fork directory. Add the upstream remote only if the checkout lacks it.

```powershell
git remote -v
# git remote add upstream https://github.com/topar12/paseo-project-groups.git
git fetch upstream
git switch main
git merge --ff-only upstream/main
git push origin main
git switch sidebar-preferences
git merge main
npm ci --ignore-scripts
npm run typecheck
npm test
```

Resolve any conflicts and review the tests before pushing sidebar-preferences to origin. The fork uses `project-groups-plus` for its plugin and sidebar view. Select **Project Groups Plus** under **Settings → Sidebar → View**. To switch back, enable the original and select **Project groups**. The two plugins store settings independently.
