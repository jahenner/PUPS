import '@material/web/list/list.js';
import '@material/web/list/list-item.js';
import '@material/web/divider/divider.js';
import '@material/web/icon/icon.js';
import '@material/web/dialog/dialog.js';
import '@material/web/button/text-button.js';

import taxonomyData from '../../../taxonomy.json';
import { savePreferences, loadPreferences, getActivityLogs, clearActivityLogs } from '../../utils/storage';
import { exportPreferences, importPreferences } from '../../utils/io';

type CategoryKey = keyof typeof taxonomyData.unified_privacy_taxonomy;
const taxonomy = taxonomyData.unified_privacy_taxonomy;

const categoryIcons: Record<string, string> = {
  "advertising_and_marketing": "mail",
  "ai_and_model_training": "psychiatry",
  "data_retention_and_usage": "folder",
  "profile_visibility_and_interactions": "group",
  "device_and_location_permissions": "location_on"
};

function formatTitle(text: string): string {
  return text.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

const userPreferences: Record<string, any> = {};

document.addEventListener('DOMContentLoaded', async () => {
  const categoryNav = document.getElementById('category-nav');
  const contentHeader = document.getElementById('content-header');
  const contentBody = document.getElementById('content-body');

  if (!categoryNav || !contentHeader || !contentBody) return;

  const savedData = await loadPreferences();
  if (savedData) {
    Object.assign(userPreferences, savedData);
  }

  let rankingDialog: any;
  setupRankingDialog();
  renderSidebar();
  
  const firstCategory = Object.keys(taxonomy)[0] as CategoryKey;
  renderCategoryContent(firstCategory);

  const settingsBtn = document.querySelector('.bottom-nav-item:last-child');
  settingsBtn?.addEventListener('click', () => {
    renderSettingsView();
  });

  async function renderSettingsView() {
    const contentHeader = document.getElementById('content-header');
    const contentBody = document.getElementById('content-body');
    if (!contentHeader || !contentBody) return;

    // Fetch and format the automated activity history
    const logs = await getActivityLogs();
    let logsHtml = '';
    
    if (logs.length === 0) {
        logsHtml = '<p style="color: var(--md-sys-color-on-surface-variant); font-size: 14px; margin: 16px;">No recent automated activity.</p>';
    } else {
        logsHtml = logs.map(log => {
            const dateStr = new Date(log.timestamp).toLocaleString();
            const stateStr = log.newState === true ? 'ON' : (log.newState === false ? 'OFF' : log.newState);
            const title = formatTitle(log.settingId);
            return `
                <div style="padding: 12px 16px; border-bottom: 1px solid var(--md-sys-color-outline-variant);">
                    <div style="font-size: 12px; color: var(--md-sys-color-on-surface-variant); margin-bottom: 4px;">${dateStr} &bull; <strong>${log.platform}</strong></div>
                    <div style="font-weight: 500; font-size: 14px; color: var(--md-sys-color-on-surface);">
                        ${title} updated to <span style="color: var(--md-sys-color-primary); font-weight: 600;">${stateStr}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    contentHeader.innerHTML = `<h1>Settings</h1><p>Manage your PUPS configuration and view recent automation history.</p>`;
    contentBody.innerHTML = `
        <div style="padding: 24px;">
            <h3>Data Management</h3>
            <div style="display: flex; gap: 16px; margin-top: 16px;">
                <md-text-button id="export-btn">Export Settings</md-text-button>
                <md-text-button id="import-btn">Import Settings</md-text-button>
            </div>
            
            <h3 style="margin-top: 40px; margin-bottom: 16px;">Automation Log</h3>
            <div id="log-container" style="max-height: 400px; overflow-y: auto; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 8px; background-color: var(--md-sys-color-surface);">
                ${logsHtml}
            </div>
            ${logs.length > 0 ? `<div style="margin-top: 16px; display: flex; justify-content: flex-end;"><md-text-button id="clear-logs-btn" style="--md-text-button-label-text-color: var(--md-sys-color-error);">Clear History</md-text-button></div>` : ''}
        </div>
    `;

    document.getElementById('export-btn')?.addEventListener('click', async () => {
        await exportPreferences(userPreferences);
    });

    document.getElementById('import-btn')?.addEventListener('click', async () => {
        const imported = await importPreferences();
        if (imported) {
            Object.assign(userPreferences, imported);
            // Reload current category view to reflect new data
            const activeNav = document.querySelector('.nav-item[active]') as HTMLElement;
            if (activeNav) renderCategoryContent(activeNav.dataset.categoryKey as CategoryKey);
        }
    });

    document.getElementById('clear-logs-btn')?.addEventListener('click', async () => {
        await clearActivityLogs();
        renderSettingsView(); // Refresh the log UI instantly
    });
  }

  function setupRankingDialog() {
    rankingDialog = document.createElement('md-dialog');
    rankingDialog.innerHTML = `
      <div slot="headline" id="dialog-title">Rank Options</div>
      <div slot="content" id="dialog-content" style="display: flex; flex-direction: column; width: 100%; min-width: 300px;">
         <div style="background-color: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); padding: 12px 16px; border-radius: 8px; margin-bottom: 16px; font-size: 14px; line-height: 20px;">
           <div style="display: flex; align-items: center; gap: 8px; font-weight: 600; margin-bottom: 4px;">
             <md-icon class="material-symbols-outlined" style="font-size: 18px;">info</md-icon>
             How Ranking Works:
           </div>
           Drag your choices to order them from most preferred to least preferred. If your top choice isn't available, PUPS will automatically fall back to your next highest available preference.
         </div>
         <p id="dialog-desc" style="margin-top: 0; margin-bottom: 16px; color: var(--md-sys-color-on-surface-variant); font-size: 14px; line-height: 20px;"></p>
         <div id="sortable-container" style="display: flex; flex-direction: column; gap: 8px;"></div>
      </div>
      <div slot="actions">
        <md-text-button id="dialog-cancel">Cancel</md-text-button>
        <md-text-button id="dialog-save">Save</md-text-button>
      </div>
    `;
    document.body.appendChild(rankingDialog);
  }

  function openRankingDialog(settingId: string, settingName: string, description: string, currentRanking: string[]) {
    const titleEl = document.getElementById('dialog-title');
    const descEl = document.getElementById('dialog-desc');
    const container = document.getElementById('sortable-container');
    let saveBtn = document.getElementById('dialog-save');
    let cancelBtn = document.getElementById('dialog-cancel');

    if (!titleEl || !descEl || !container || !saveBtn || !cancelBtn) return;

    titleEl.innerText = settingName;
    descEl.innerText = description;

    let items = [...currentRanking];
    let draggedItemIndex: number | null = null;

    function renderList() {
      container!.innerHTML = '';
      items.forEach((optText, index) => {
        const el = document.createElement('div');
        el.className = 'draggable-item';
        el.draggable = true;
        el.innerHTML = `
          <md-icon class="material-symbols-outlined" style="color: var(--md-sys-color-on-surface-variant);">drag_indicator</md-icon>
          <span style="flex:1; margin-left: 12px;"><b>${index + 1}.</b> ${optText}</span>
        `;
        el.addEventListener('dragstart', () => { draggedItemIndex = index; el.classList.add('dragging'); });
        el.addEventListener('dragend', () => { draggedItemIndex = null; el.classList.remove('dragging'); });
        el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
        el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (draggedItemIndex !== null && draggedItemIndex !== index) {
            const item = items[draggedItemIndex];
            items.splice(draggedItemIndex, 1);
            items.splice(index, 0, item);
            renderList();
          }
        });
        container!.appendChild(el);
      });
    }

    renderList();

    const newSaveBtn = saveBtn.cloneNode(true);
    const newCancelBtn = cancelBtn.cloneNode(true);
    saveBtn.replaceWith(newSaveBtn);
    cancelBtn.replaceWith(newCancelBtn);

    newSaveBtn.addEventListener('click', async () => {
      userPreferences[settingId] = items;
      await savePreferences(userPreferences);
      rankingDialog.close();
      const activeNav = document.querySelector('.nav-item[active]') as HTMLElement;
      if (activeNav) renderCategoryContent(activeNav.dataset.categoryKey as CategoryKey);
    });
    newCancelBtn.addEventListener('click', () => rankingDialog.close());
    rankingDialog.show();
  }

  function renderSidebar() {
    if (!categoryNav) return;
    Object.keys(taxonomy).forEach((key) => {
      const listItem = document.createElement('md-list-item');
      listItem.className = 'nav-item';
      listItem.setAttribute('type', 'button');
      if (key === Object.keys(taxonomy)[0]) listItem.setAttribute('active', 'true');
      listItem.dataset.categoryKey = key;
      listItem.innerHTML = `<md-icon slot="start" class="material-symbols-outlined">${categoryIcons[key]}</md-icon><div slot="headline">${formatTitle(key)}</div>`;
      listItem.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(el => el.removeAttribute('active'));
        listItem.setAttribute('active', 'true');
        renderCategoryContent(key as CategoryKey);
      });
      categoryNav.appendChild(listItem);
    });
  }

  function renderCategoryContent(categoryKey: CategoryKey) {
    if (!contentHeader || !contentBody) return;
    contentHeader.innerHTML = `<h1>${formatTitle(categoryKey)}</h1><p>${taxonomy[categoryKey].category_description}</p>`;
    contentBody.innerHTML = '';

    Object.entries(taxonomy[categoryKey].subcategories).forEach(([subCategoryKey, settings]) => {
      const section = document.createElement('div');
      section.className = 'subcategory-section';
      section.innerHTML = `<div class="subcategory-title">${formatTitle(subCategoryKey)}</div>`;
      const listContainer = document.createElement('md-list');

      Object.entries(settings).forEach(([settingName, settingData]) => {
        const setting = settingData as { id: string, type: string, description: string, options?: string[] };
        const settingId = setting.id;
        const listItem = document.createElement('md-list-item');
        listItem.innerHTML = `<div slot="headline">${settingName}</div><div slot="supporting-text"></div>`;
        const supportingText = listItem.querySelector('[slot="supporting-text"]') as HTMLElement;

        if (setting.type === "Bool") {
          supportingText.innerText = setting.description;
          
          const container = document.createElement('div');
          container.slot = 'end';
          container.className = 'tri-toggle-container';
          
          // Map stored true/false to allow/deny for the UI
          const storedValue = userPreferences[settingId];
          let currentState = 'unset';
          if (storedValue === true) currentState = 'allow';
          else if (storedValue === false) currentState = 'deny';
          
          container.dataset.state = currentState;
          container.innerHTML = `<div class="tri-toggle-thumb"></div>`;
          
          container.addEventListener('click', async () => {
            const states = ['unset', 'allow', 'deny'];
            const next = states[(states.indexOf(container.dataset.state!) + 1) % 3];
            container.dataset.state = next;
            
            // Map allow/deny back to boolean true/false, or delete if unset
            if (next === 'allow') {
              userPreferences[settingId] = true;
            } else if (next === 'deny') {
              userPreferences[settingId] = false;
            } else {
              delete userPreferences[settingId];
            }
            
            await savePreferences(userPreferences);
          });
          listItem.appendChild(container);
        
        } else if (setting.type === "RankedList" && setting.options) {
          const isSet = !!userPreferences[settingId];
          const statusText = isSet ? `★ Top Choice: ${userPreferences[settingId][0]}` : `Action Required: Tap to rank preferences`;
          
          // Apply 'status-required' class if not set for CSS targeting in options.css
          const statusClass = isSet ? 'status-set' : 'status-required';
          
          supportingText.innerHTML = `${setting.description}<br><span class="${statusClass}">${statusText}</span>`;
          
          listItem.setAttribute('type', 'button');
          const chevron = document.createElement('md-icon');
          chevron.slot = 'end';
          chevron.className = 'material-symbols-outlined';
          chevron.innerText = 'chevron_right';
          listItem.appendChild(chevron);

          listItem.addEventListener('click', () => {
            openRankingDialog(settingId, settingName, setting.description, isSet ? userPreferences[settingId] : [...setting.options!]);
          });
        }
        listContainer.appendChild(listItem);
      });
      section.appendChild(listContainer);
      contentBody.appendChild(section);
    });
  }
});