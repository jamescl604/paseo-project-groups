# Sidebar preferences

This branch builds on [Project Groups 1.8.0](https://github.com/topar12/paseo-project-groups/tree/eb2c9e78d97ef9ed647017b40f45ba873a112292). Search follows the behavior described by [Sidebar Plus](https://github.com/finly/paseo-sidebar-plus) and is implemented here using Paseo queries.

## Using the sidebar

- Search matches workspace names, titles, branches, labels, project names and hosts in both views. Clear the field to restore your folds.
- Under **Project Groups Plus → Appearance**, turn search off, name the default group (initially **Other**) or enable **Group projects by host**. These preferences are per device. The default group automatically collects projects with no assignment.
- In **Display → Show**, choose **Group projects by host** for the host hierarchy or **Host name tags** for labels alongside projects from multiple hosts. These switches share the preferences in Appearance.
- **Appearance → Group and project icons** controls all group and project icons, including the default group’s folder. When off, folded status badges move to the right of the name. Your chosen icons and project folder preference are preserved.
- **Appearance → Text size → Paseo default** uses the standard Paseo 0.21.2 sizes of 14 for workspace titles, 13 for projects and 12 for headings. Saved numeric sizes stay in effect until you select this preset.
- Host view applies to **By project**. Pinned workspaces appear under their own projects. A project nested under a parent on another host appears on its own host. Switching back restores the original nesting. Groups are shared across hosts, including their names, colors and fold state.
- Right-click a project or workspace on desktop to open the plugin’s action dialog. The [sidebar SDK](https://paseo.sh/docs/plugins/sidebar-views.md) does not expose the built-in project and workspace menus. The existing action buttons remain available.
- Open a group’s icon and color dialog. Choose **Icon color** or **Name color**, then select a swatch, enter six hex digits, open **Color wheel** or select **Match theme**. The latter follows the active accent. **Same as icon** re-links the name. Emoji retain their own colors.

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
