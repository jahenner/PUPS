import '@material/web/list/list.js';
import '@material/web/list/list-item.js';
import '@material/web/divider/divider.js';
import '@material/web/switch/switch.js';
import '@material/web/icon/icon.js';
import '@material/web/select/outlined-select.js';
import '@material/web/select/select-option.js';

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

  renderSidebar();
  
  const firstCategory = Object.keys(taxonomy)[0] as CategoryKey;
  renderCategoryContent(firstCategory);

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
        // Cast the settingData so TypeScript knows its shape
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
        supportingText.innerText = setting.description;

        listItem.appendChild(avatar);
        listItem.appendChild(headline);
        listItem.appendChild(supportingText);

        // Render the correct UI component based on the taxonomy type
        if (setting.type === "Bool") {
          const switchControl = document.createElement('md-switch');
          switchControl.slot = 'end';
          listItem.appendChild(switchControl);
        } else if (setting.type === "RankedList" && setting.options) {
          const selectControl = document.createElement('md-outlined-select');
          selectControl.slot = 'end';
          // Make it look clean by removing the floating label
          selectControl.style.width = '200px';

          setting.options.forEach((optText) => {
            const option = document.createElement('md-select-option');
            option.value = optText;
            
            const optionHeadline = document.createElement('div');
            optionHeadline.slot = 'headline';
            optionHeadline.innerText = optText;
            
            option.appendChild(optionHeadline);
            selectControl.appendChild(option);
          });

          // Pre-select the first option as default
          selectControl.value = setting.options[0];
          
          listItem.appendChild(selectControl);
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