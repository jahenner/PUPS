# PUPS: Personal Unified Privacy Selections

**A Georgia Tech Practicum Project bridging the gap between broad browser privacy signals and deep, account-specific configurations.**

---

PUPS is a localized Personal Information Management System (PIMS) implemented as a Chrome Extension. It reclaims user agency by replacing the cognitive burden of navigating deceptive dark patterns and fragmented privacy menus with a centralized, automated execution engine.

PUPS allows users to define their privacy boundaries once through a "Single Choice" taxonomy and automatically enforces those settings across disparate, complex digital platforms like Facebook, Amazon, and ChatGPT.

## Key Features

- **The "Single Choice" Principle:** A centralized UI where users configure high-level privacy choices (e.g., location tracking, AI model training, behavioral advertising) a single time.

- **Distributed State-Machine:** A resilient, background-based navigation orchestrator that manages "dumb" content-script workers. This architecture effortlessly traverses complex DOMs, deeply nested menus, and both Single-Page Applications (SPAs) and Multi-Page Applications (MPAs), maintaining state across hard page reloads.

- **On-Device Semantic AI (Zero-Trust Privacy):** Rather than relying on brittle CSS selectors, PUPS uses an entirely local WebAssembly Natural Language Processing (NLP) pipeline. It utilizes the all-MiniLM-L6-v2 model within a secure offscreen document to mathematically map ambiguous corporate jargon to the centralized taxonomy, ensuring a high precision rate without ever sending privacy data to a cloud API.

- **KLM-GOMS Friction Reduction:** Empirically reduces the administrative burden of privacy configuration. Automated execution cuts over 170 manual clicks and 16.5 minutes of cognitive load into a single automated action.

## Technical Architecture

The framework relies on a dual-engine architecture:

- **Navigation (The Orchestrator):** A distributed state-machine managed by a background Service Worker. It processes a linear task queue (NAVIGATE, PROCESS, BACKTRACK) based on JSON platform definitions (accounts.json), dispatching localized commands to content scripts injected into the target page.

- **Comprehension (The AI Pipeline):** When a content script locates privacy toggles, it scrapes the surrounding text and sends it to the secure offscreen.html environment. The local WebAssembly NLP engine converts this text into vector embeddings, utilizing Cosine Similarity to compare it against the predefined taxonomy.json. If the confidence score exceeds the strict threshold (currently 0.45), the agent safely simulates the necessary React/Angular click events to alter the setting.

## Development Setup

### Prerequisites

- Node.js (v18 or higher recommended)

- npm (v9 or higher recommended)

### Installation

Clone the repository:
```
git clone https://github.com/jahenner/PUPS.git
cd PUPS
```

Install dependencies (Ensure you are using the modern, stable stack as outlined in our dependency fixes):
```
npm install
```

### Running the Dev Server

To launch the Vite development server with Hot Module Replacement (HMR) for the extension:
```
npm run dev
```

### Loading the Extension in Chrome

- Open Google Chrome and navigate to `chrome://extensions/`.

- Enable Developer mode using the toggle switch in the top right corner.

- Click the Load unpacked button.

- Select the dist directory that was generated in your project folder after running the dev server.

- Pin the PUPS extension to your toolbar for easy access.

## Security and Vulnerability Note

If you experience issues with the Vite dev server failing to connect, ensure you have completely uninstalled the deprecated @crxjs/vite-plugin@beta and are using the stable @latest version along with a modern version of Vite (v6+). You may need to clear your node modules and package-lock.json if old versions persist.

## The Roadmap: The PUPS Token

While the current browser extension automates UI navigation, the long-term vision of this project is to transition PUPS into a web-wide protocol standard.

Because the taxonomy distills complex configurations into a finite set of universally understood choices, an individual's entire privacy profile can be mathematically represented as a cryptographic token of approximately 18 bytes. Ultimately, PUPS aims to bypass fragile user interfaces entirely by transmitting this lightweight payload directly to corporate APIs upon account creation or login, achieving instant, frictionless, protocol-level consent.