# Personal Unified Privacy Selections (PUPS) Framework 🛡️

*A Georgia Tech Practicum Project bridging the gap between broad browser privacy signals and deep, account-specific configurations.*

---

## 📖 Overview

### The Problem: The Illusion of Informed Consent
Modern digital privacy relies on an impossible standard. Seminal privacy studies show that reading every privacy policy an average consumer encounters would require roughly 250 hours per year, rendering traditional "notice and choice" frameworks functionally obsolete. To exploit this reality, applications frequently deploy **dark patterns** and fragmented legal text to obscure data-sharing configurations. 

While decentralized technical standards have emerged to combat tracking, they contain critical structural gaps:
* **Cookie Consent Managers:** Operate superficially at the Document Object Model (DOM) layer.
* **Global Privacy Control (GPC):** Acts as a legally enforceable, but binary and unauthenticated HTTP header signal. 

Neither of these can log into a user's private account profile to manage deep internal configurations, such as data retention windows, account visibility, or algorithmic feed personalization. 

### The Solution: PUPS
The **Personal Unified Privacy Selections (PUPS)** framework operates as a specialized Personal Information Management System (PIMS). It provides a centralized interface where a user defines their multi-tiered privacy preferences (e.g., strict, balanced, open) just *once*. 

Rather than replacing existing standards like GPC, PUPS explicitly supplements them. It targets the deep, authenticated application settings that browser-level signals simply cannot reach.

---

## 🏗️ Architecture: The "Guided Mode"

To ensure absolute user privacy, **data never leaves the user's device.** PUPS operates 100% locally as a Manifest V3 Chrome Extension, utilizing the user's existing authenticated browser sessions.

Instead of running invisibly in the background, PUPS utilizes a **Guided Mode** via the Chrome Side Panel. This serves a dual purpose: it automates the configuration while educating the user. By visually driving the browser and forcing the user to watch the extension navigate deeply buried menus, PUPS highlights the sheer tediousness and intentional obfuscation of modern privacy controls.

**Core Technical Components:**
1. **The Side Panel UI:** A centralized dashboard where users define their universal privacy taxonomy.
2. **Local State Management (`chrome.storage`):** Securely stores the user's selections directly within the browser environment.
3. **Client-Side Fuzzy Matching:** Utilizes lightweight JavaScript string matching (e.g., Fuse.js) injected via Content Scripts to locate semantic privacy toggles despite dynamic or localized UI changes.
4. **DOM Automation:** Programmatically triggers navigation and click events to align the platform's settings with the user's PUPS configuration.

**Supported Pilot Platforms:**
* Facebook (Social Media)
* Amazon (E-Commerce)
* ChatGPT (Productivity & AI)

---

## 🗂️ The Privacy Taxonomy

To standardize settings across vastly different platforms, the PUPS framework utilizes a unified JSON taxonomy divided into five core categories:

* **🎯 Advertising & Marketing:** Controls for general ad personalization, behavioral/activity targeting, profile-based targeting (e.g., employment, relationship status), and sensitive ad topics (e.g., politics, alcohol).
* **🤖 AI & Model Training:** Permissions governing how personal content, voice, and video recordings are used to train artificial intelligence models or improve AI-assisted features.
* **💾 Data Retention & Usage:** Rules managing how long platforms are allowed to store your history, recordings, and off-platform activity data.
* **👁️ Profile Visibility & Interactions:** Granular controls dictating the public visibility of your basic information, who can interact with your content, and network discoverability (e.g., search engine linking).
* **📍 Device & Location Permissions:** Hardware-level permissions governing general location access and approximate location sharing with third parties.

---

## 🚀 Getting Started

*(Installation and setup instructions will be documented here as development progresses.)*

### Prerequisites
* Google Chrome (v114+ recommended for Side Panel API support)
* Node.js & npm (for building the extension)

---

## 🎓 Academic Context

This project is developed as a practicum project for the **Georgia Institute of Technology**.
