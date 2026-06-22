import '@material/web/list/list.js';
import '@material/web/list/list-item.js';
import '@material/web/divider/divider.js';
import '@material/web/switch/switch.js';
import '@material/web/icon/icon.js';
import '@material/web/dialog/dialog.js';
import '@material/web/button/text-button.js';

// Import the JSON file directly
import taxonomyData from '../../../taxonomy.json';

// Define the shape of our taxonomy for TypeScript
type CategoryKey = keyof typeof taxonomyData.unified_privacy_taxonomy;
const taxonomy = taxonomyData.unified_privacy_taxonomy;

// Map backend category keys to Material Icons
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

document.addEventListener('DOMContentLoaded', () => {
  const categoryNav = document.getElementById('category-nav');
  const contentHeader = document.getElementById('content-header');
  const contentBody = document.getElementById('content-body');

  if (!categoryNav || !contentHeader || !contentBody) return;

  // In-memory store for user's ranked preferences
  const userRankings = new Map<string, string[]>();
  let rankingDialog: any;

  setupRankingDialog();
  renderSidebar();
  
  const firstCategory = Object.keys(taxonomy)[0] as CategoryKey;
  renderCategoryContent(firstCategory);

  function setupRankingDialog() {
    rankingDialog = document.createElement('md-dialog');
    rankingDialog.innerHTML = `
      <div slot="headline" id="dialog-title">Rank Options</div>
      <div slot="content" id="dialog-content" style="display: flex; flex-direction: column; width: 100%; min-width: 300px;">
         <p id="dialog-desc" style="margin-top: 0; margin-bottom: 16px; color: var(--md-sys-color-on-surface-variant); font-size: 14px; line-height: 20px;"></p>
         <div id="sortable-container" style="display: flex; flex-direction: column; gap: 8px;"></div>
      </div>
      <div slot="actions">
        <md-text-button id="dialog-cancel">Cancel</md-text-button>
        <md-text-button id="dialog-save">Save</md-text-button>
      </div>
    `;
    document.body.appendChild(rankingDialog);

    // Inject CSS specifically for the drag-and-drop elements
    const style = document.createElement('style');
    style.textContent = `
      .draggable-item {
        padding: 12px 16px;
        background: var(--md-sys-color-surface-container-high, #ECE6F0);
        border-radius: 8px;
        display: flex;
        align-items: center;
        cursor: grab;
        user-select: none;
        border: 2px solid transparent;
        transition: background 0.2s, border-color 0.2s, opacity 0.2s;
      }
      .draggable-item:active { cursor: grabbing; }
      .draggable-item.dragging { opacity: 0.4; }
      .draggable-item.drag-over { 
        border-color: var(--md-sys-color-primary, #6750A4); 
        background: var(--md-sys-color-secondary-container, #E8DEF8); 
      }
    `;
    document.head.appendChild(style);
  }

  function openRankingDialog(settingName: string, description: string, currentRanking: string[]) {
    const titleEl = document.getElementById('dialog-title');
    const descEl = document.getElementById('dialog-desc');
    const container = document.getElementById('sortable-container');
    let saveBtn = document.getElementById('dialog-save');
    let cancelBtn = document.getElementById('dialog-cancel');

    if (!titleEl || !descEl || !container || !saveBtn || !cancelBtn) return;

    titleEl.innerText = settingName;
    
    // Inject the description along with a styled MD3 informational card explaining the fallback logic
    descEl.innerHTML = `
      ${description}
      <div style="margin-top: 12px; padding: 12px; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); border-radius: 8px; font-size: 13px; display: flex; gap: 8px; align-items: start;">
        <md-icon class="material-symbols-outlined" style="font-size: 18px;">info</md-icon>
        <div>
          <strong>How Ranking Works:</strong> Drag and drop the options below to prioritize them. If a specific platform does not support your #1 choice, PUPS will automatically fall back to your next highest available preference.
        </div>
      </div>
    `;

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

        // Native Drag and Drop Event Listeners
        el.addEventListener('dragstart', (e) => {
          draggedItemIndex = index;
          el.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', ''); // Required for Firefox
          }
        });

        el.addEventListener('dragend', () => {
          draggedItemIndex = null;
          el.classList.remove('dragging');
          container!.querySelectorAll('.draggable-item').forEach(i => i.classList.remove('drag-over'));
        });

        el.addEventListener('dragover', (e) => {
          e.preventDefault(); // Necessary to allow dropping
          if (draggedItemIndex === null || draggedItemIndex === index) return;
          el.classList.add('drag-over');
        });

        el.addEventListener('dragleave', () => {
          el.classList.remove('drag-over');
        });

        el.addEventListener('drop', (e) => {
          e.preventDefault();
          if (draggedItemIndex === null || draggedItemIndex === index) return;

          // Reorder the array based on drop position
          const draggedItem = items[draggedItemIndex];
          items.splice(draggedItemIndex, 1);
          items.splice(index, 0, draggedItem);

          renderList(); // Re-render the dialog list to show new order
        });

        container!.appendChild(el);
      });
    }

    renderList();

    // Clone buttons to safely remove old event listeners from previous dialog opens
    const newSaveBtn = saveBtn.cloneNode(true);
    const newCancelBtn = cancelBtn.cloneNode(true);
    saveBtn.replaceWith(newSaveBtn);
    cancelBtn.replaceWith(newCancelBtn);

    newSaveBtn.addEventListener('click', () => {
      userRankings.set(settingName, items);
      rankingDialog.close();
      
      // Re-render the current category so the "#1 Priority" text updates
      const activeNav = document.querySelector('.nav-item[active]') as HTMLElement;
      if (activeNav && activeNav.dataset.categoryKey) {
        renderCategoryContent(activeNav.dataset.categoryKey as CategoryKey);
      }
    });

    newCancelBtn.addEventListener('click', () => {
      rankingDialog.close();
    });

    rankingDialog.show();
  }

  function renderSidebar() {
    if (!categoryNav) return;
    categoryNav.innerHTML = '';

    Object.keys(taxonomy).forEach((key) => {
      const isFirst = key === Object.keys(taxonomy)[0];
      
      const listItem = document.createElement('md-list-item');
      listItem.className = 'nav-item';
      listItem.setAttribute('type', 'button');
      if (isFirst) listItem.setAttribute('active', 'true');
      
      listItem.dataset.categoryKey = key;

      listItem.innerHTML = `
        <md-icon slot="start" class="material-symbols-outlined">${categoryIcons[key] || 'label'}</md-icon>
        <div slot="headline">${formatTitle(key)}</div>
      `;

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
    
    const categoryData = taxonomy[categoryKey];
    const formattedCategoryTitle = formatTitle(categoryKey);
    const initialLetter = formattedCategoryTitle.charAt(0);

    contentHeader.innerHTML = `
      <div class="header-avatar">${initialLetter}</div>
      <div class="header-text">
        <h1>${formattedCategoryTitle}</h1>
        <p>${categoryData.category_description}</p>
      </div>
    `;

    contentBody.innerHTML = '';

    Object.entries(categoryData.subcategories).forEach(([subCategoryKey, settings]) => {
      
      const section = document.createElement('div');
      section.className = 'subcategory-section';
      
      const sectionTitle = document.createElement('div');
      sectionTitle.className = 'subcategory-title';
      sectionTitle.innerText = formatTitle(subCategoryKey);
      section.appendChild(sectionTitle);

      const listContainer = document.createElement('md-list');

      Object.entries(settings).forEach(([settingName, settingData], index) => {
        const setting = settingData as { type: string, description: string, options?: string[] };

        const listItem = document.createElement('md-list-item');
        
        const avatar = document.createElement('div');
        avatar.slot = 'start';
        avatar.className = 'setting-avatar';
        avatar.innerText = initialLetter;

        const headline = document.createElement('div');
        headline.slot = 'headline';
        headline.innerText = settingName;

        const supportingText = document.createElement('div');
        supportingText.slot = 'supporting-text';

        listItem.appendChild(avatar);
        listItem.appendChild(headline);
        listItem.appendChild(supportingText);

        if (setting.type === "Bool") {
          supportingText.innerText = setting.description;
          
          const switchControl = document.createElement('md-switch');
          switchControl.slot = 'end';
          listItem.appendChild(switchControl);
        
        } else if (setting.type === "RankedList" && setting.options) {
          // Initialize default ranking in memory if it doesn't exist
          if (!userRankings.has(settingName)) {
            userRankings.set(settingName, [...setting.options]);
          }

          // Show the description AND the current #1 Fallback choice
          const currentTopChoice = userRankings.get(settingName)![0];
          supportingText.innerText = `${setting.description}\nCurrently selected: ${currentTopChoice}`;
          
          // Make the whole list item clickable
          listItem.setAttribute('type', 'button');

          const chevronControl = document.createElement('md-icon');
          chevronControl.slot = 'end';
          chevronControl.className = 'material-symbols-outlined';
          chevronControl.innerText = 'chevron_right';
          listItem.appendChild(chevronControl);

          listItem.addEventListener('click', () => {
            openRankingDialog(settingName, setting.description, userRankings.get(settingName)!);
          });
        }

        listContainer.appendChild(listItem);

        if (index < Object.entries(settings).length - 1) {
          const divider = document.createElement('md-divider');
          listContainer.appendChild(divider);
        }
      });

      section.appendChild(listContainer);
      contentBody.appendChild(section);
    });
  }
});