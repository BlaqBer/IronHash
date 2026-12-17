<p align="center">
  <img src="assets/ironhash-banner.png" alt="IronHash Banner" width="100%" />
</p>

<h3 align="center">
  ⚒️ Forja Descentralizada de Enanos & Economía Tokenizada en Ethereum ⚒️
</h3>

<p align="center">
  <a href="https://sepolia.etherscan.io/">
    <img src="https://img.shields.io/badge/Ethereum-Sepolia_Testnet-3C3C3D?style=for-the-badge&logo=ethereum&logoColor=F59E0B" alt="Ethereum Sepolia" />
  </a>
  <img src="https://img.shields.io/badge/Solidity-Smart_Contracts-1E1B4B?style=for-the-badge&logo=solidity&logoColor=white" alt="Solidity" />
  <img src="https://img.shields.io/badge/Chainlink-VRF_v2.5-375BD2?style=for-the-badge&logo=chainlink&logoColor=white" alt="Chainlink VRF" />
  <img src="https://img.shields.io/badge/IPFS-Pinata-65C2CB?style=for-the-badge&logo=ipfs&logoColor=black" alt="IPFS" />
  <img src="https://img.shields.io/badge/React_19-Vite_7-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/Hardhat_3-Ethers_v6-FFF100?style=for-the-badge&logo=ethereum&logoColor=black" alt="Hardhat 3" />
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker" />
</p>

<p align="center">
  <a href="#-las-4-zonas-de-la-dapp">Zonas del Juego</a> •
  <a href="#-economía-y-rarezas">Economía & Rarezas</a> •
  <a href="#-contratos-desplegados-sepolia">Contratos</a> •
  <a href="#-cómo-ejecutar-el-proyecto">Instalación</a> •
  <a href="#-arquitectura-del-repositorio">Arquitectura</a>
</p>

---

**IronHash** es una dApp Web3 de *gaming* con estética pixel art desplegada en **Ethereum Sepolia**. Combina un token fungible (**`RUNE` / ERC-20**), objetos coleccionables únicos (**`IRON` / ERC-721**) con aleatoriedad criptográficamente verificable vía **Chainlink VRF v2.5**, metadatos inmutables en **IPFS (Pinata)** y un **Marketplace P2P** con intercambio atómico y comisión automática a tesorería.

---

## 🖼️ Presentación Informativa del proyecto

https://blaqber.github.io/PresentacionIronHash/Diapppostivias-Defensa-Blockchain.html

---


## 🏰 Las 4 Zonas de la dApp

| Zona | Función Principal |
| :--- | :--- |
| 🏠 **La Casa** *(Faucet & Inventario)* | Reclama **100 RUNE cada 24h** desde el Faucet y explora tus NFTs forjados con sus imágenes y atributos cargados desde IPFS. |
| 🔥 **La Forja** *(Minting Aleatorio)* | Aprueba **10 RUNE** y encomienda una pieza a los enanos. Chainlink VRF v2.5 define la rareza, quema los RUNE en custodia (*token sink*) y acuña el NFT. Incluye `refund` de seguridad si el callback fallara. |
| ⚖️ **El Mercado** *(Marketplace P2P)* | Lista tus objetos fijando un precio en `RUNE` o compra piezas de otros jugadores mediante **Atomic Swap** sin intermediarios. |
| 🍺 **La Taberna** *(Explorador)* | Consulta las direcciones de los contratos verificados y el historial de tus transacciones directo en **Sepolia Etherscan**. |

---

## 💎 Economía y Rarezas

Cada forja cuesta **10 RUNE** (quemados para controlar la inflación) y el Marketplace distribuye cada venta en **97.5% vendedor / 2.5% tesorería**.

| Rareza | Probabilidad | Distribución |
| :--- | :---: | :--- |
| ⚪ **Común** *(Common)* | **60%** | `████████████░░░░░░░░` |
| 🔵 **Rara** *(Rare)* | **25%** | `█████░░░░░░░░░░░░░░░` |
| 🟣 **Épica** *(Epic)* | **12%** | `██▌░░░░░░░░░░░░░░░░░` |
| 🟡 **Legendaria** *(Legendary)* | **3%** | `▋░░░░░░░░░░░░░░░░░░░` |

---

## 📜 Contratos Desplegados (Sepolia)

Red: **Ethereum Sepolia** (`Chain ID: 11155111`) — Verificados en **Etherscan**, **Blockscout** y **Sourcify**.

| Contrato | Estándar / Módulos | Dirección Verificada |
| :--- | :--- | :--- |
| **RuneToken (`RUNE`)** | `ERC-20` + `Burnable` + `Ownable` + Faucet (100 RUNE/24h) | [`0xbf1710...62869B`](https://sepolia.etherscan.io/address/0xbf171063eF03dE6Ef2Fa331eD8840f991362869B#code) |
| **IronHashItems (`IRON`)** | `ERC-721` + Chainlink VRF v2.5 + Escrow/Refund + IPFS | [`0x932830...e3A300`](https://sepolia.etherscan.io/address/0x93283048Af79a704ce0f3e514ab7B6125Ce3A300#code) |
| **Marketplace** | P2P *Atomic Swap* (97.5% vendedor / 2.5% tesorería) | [`0x0900ED...00E78c`](https://sepolia.etherscan.io/address/0x0900EDd91D03097299eF58129a72eB0C7100E78c#code) |

---

## 🚀 Cómo Ejecutar el Proyecto

> **Requisitos previos:** `Node.js 22+`, `npm`, y **MetaMask** conectada a la red **Sepolia** con algo de SepoliaETH para gas. *(Opcional: Docker + Docker Compose)*.

### Opción A — Frontend en modo desarrollo *(Recomendada)*
El frontend ya apunta a los contratos desplegados en Sepolia (`frontend/src/config.ts`) y **no requiere llaves privadas**:

```bash
cd frontend
npm install
npm run dev
```
Abre `http://localhost:5173` y conecta tu wallet de MetaMask en Sepolia.

### Opción B — Levantar con Docker Compose
```bash
docker compose up --build
```
Disponible en `http://localhost:8080`.

<details>
<summary>🧪 <b>Compilar y ejecutar pruebas de los Smart Contracts (Hardhat 3)</b></summary>

<br />

```bash
cd contracts
npm install
```

Para compilar y correr pruebas en local sin archivo `.env`, define una URL de RPC temporal:

**PowerShell (Windows):**
```powershell
$env:SEPOLIA_RPC_URL="[https://rpc.sepolia.org](https://rpc.sepolia.org)"
npx hardhat compile
npx hardhat test
```

**Bash (Linux / macOS):**
```bash
SEPOLIA_RPC_URL="[https://rpc.sepolia.org](https://rpc.sepolia.org)" npx hardhat compile
SEPOLIA_RPC_URL="[https://rpc.sepolia.org](https://rpc.sepolia.org)" npx hardhat test
```

> Para redesplegar en Sepolia, crea `contracts/.env` a partir de `.env.example` con tus credenciales (`SEPOLIA_RPC_URL`, `SEPOLIA_PRIVATE_KEY`, `ETHERSCAN_API_KEY`, `VRF_COORDINATOR`, `VRF_SUBSCRIPTION_ID`, `VRF_KEY_HASH`, `BASE_URI`).

</details>

---

## 📂 Arquitectura del Repositorio

<details>
<summary><b>Ver árbol de archivos completo</b></summary>

```text
IronHash/
├── assets/             # Banner pixel art y recursos visuales del README
├── contracts/          # Hardhat 3 (TypeScript + Mocha + Ethers v6)
│   ├── contracts/      # RuneToken.sol, IronHashItems.sol, Marketplace.sol y mocks
│   ├── ignition/       # Módulos y registros de despliegue en Sepolia
│   ├── scripts/        # Scripts de mantenimiento (set-base-uri, gas limit, etc.)
│   ├── test/           # Pruebas unitarias (simulación VRF y hardfork Amsterdam)
│   └── deployments.md  # Historial técnico y direcciones desplegadas en Sepolia
├── frontend/           # dApp Web (React 19 + TypeScript + Vite 7 + Ethers v6)
│   ├── src/zones/      # La Casa, La Forja, El Mercado y La Taberna
│   ├── Dockerfile      # Build multi-stage servido con Nginx
│   └── nginx.conf
├── metadata/           # Archivos JSON ERC-721 (common, rare, epic, legendary) en IPFS
├── docker-compose.yml  # Levanta el frontend en http://localhost:8080
└── DEFENSA_IRONHASH.md # Guía completa de arquitectura y defensa del proyecto
```

</details>

---

<p align="center">
  Desarrollado por <b>Grupo 1 — Angel & Miguel</b> · Proyecto de Blockchain (Ethereum)
</p>
