import '@material/web/list/list.js';
import '@material/web/list/list-item.js';
import '@material/web/divider/divider.js';
import '@material/web/switch/switch.js';
import '@material/web/icon/icon.js';

// Import the JSON file directly thanks to "resolveJsonModule: true" in tsconfig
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

// Helper function to format snake_case to Title Case
function formatTitle(text: string): string {
  return text.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

document.addEventListener('DOMContentLoaded', () => {
  const categoryNav = document.getElementById('category-nav');
  const contentHeader = document.getElementById('content-header');
  const contentBody = document.getElementById('content-body');

  if (!categoryNav || !contentHeader || !contentBody) return;

  // Initialize the UI
  renderSidebar();
  
  // Set the first category as active by default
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
      
      // Store the key so we know what to render when clicked
      listItem.dataset.categoryKey = key;

      listItem.innerHTML = `
        <md-icon slot="start" class="material-symbols-outlined">${categoryIcons[key] || 'label'}</md-icon>
        <div slot="headline">${formatTitle(key)}</div>
      `;

      listItem.addEventListener('click', () => {
        // Remove active state from all items
        document.querySelectorAll('.nav-item').forEach(el => el.removeAttribute('active'));
        // Add active state to clicked item
        listItem.setAttribute('active', 'true');
        // Render content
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

    // 1. Render the Header Banner
    contentHeader.innerHTML = `
      <div class="header-avatar">${initialLetter}</div>
      <div class="header-text">
        <h1>${formattedCategoryTitle}</h1>
        <p>${categoryData.category_description}</p>
      </div>
    `;

    // 2. Render the Subcategories and Settings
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
        const settingType = (settingData as any).type;
        const settingDescription = (settingData as any).description;

        const listItem = document.createElement('md-list-item');
        
        // Setup Avatar
        const avatar = document.createElement('div');
        avatar.slot = 'start';
        avatar.className = 'setting-avatar';
        avatar.innerText = initialLetter;

        // Setup Text
        const headline = document.createElement('div');
        headline.slot = 'headline';
        headline.innerText = settingName;

        const supportingText = document.createElement('div');
        supportingText.slot = 'supporting-text';
        supportingText.innerText = settingDescription;

        // Append base elements
        listItem.appendChild(avatar);
        listItem.appendChild(headline);
        listItem.appendChild(supportingText);

        // Determine trailing UI component based on taxonomy type
        if (settingType === "Bool") {
          const switchControl = document.createElement('md-switch');
          switchControl.slot = 'end';
          listItem.appendChild(switchControl);
        } else if (settingType === "[List Selection]") {
          const chevronIcon = document.createElement('md-icon');
          chevronIcon.slot = 'end';
          chevronIcon.className = 'material-symbols-outlined';
          chevronIcon.innerText = 'chevron_right';
          listItem.appendChild(chevronIcon);
        }

        listContainer.appendChild(listItem);

        // Add a divider if it's not the last item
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