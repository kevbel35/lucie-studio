/* Native sidebar only. This handler never opens a browser tab or accesses listings. */
const api = globalThis.browser || chrome;
api.action.onClicked.addListener(tab => {
  // Keep the call synchronous with the toolbar click: Firefox needs user activation.
  const opened = api.sidebarAction
    ? api.sidebarAction.open()
    : api.sidePanel.open({windowId: tab.windowId});
  Promise.resolve(opened).catch(error => console.error('Lucie : ouverture de la barre latérale impossible.', error));
});
