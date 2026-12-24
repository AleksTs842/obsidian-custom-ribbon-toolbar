export const TOOLBAR_SEARCH_COMMAND_ID = 'open-toolbar-search';

export function toolbarSearchCommandId(pluginId: string): string {
  return `${pluginId}:${TOOLBAR_SEARCH_COMMAND_ID}`;
}
