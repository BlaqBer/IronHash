# IronHash

Proyecto universitario de blockchain: contratos inteligentes en Sepolia + dApp web.

## Estructura

```
IronHash/
├── contracts/   Hardhat 3 (mocha + ethers, TypeScript): contratos, tests y despliegue
└── web/         dApp (Vite + React) — pendiente
```

## Requisitos

- Node.js 22+ (probado con v24.16.0)
- npm

## Contratos

```bash
cd contracts
npm install
cp .env.example .env   # completa SEPOLIA_RPC_URL y SEPOLIA_PRIVATE_KEY (nunca subas .env)
npx hardhat compile
npx hardhat test
```

El contrato de ejemplo (`Counter`) viene de la plantilla de Hardhat y se reemplazará.

## Web

Ver `web/README.md`. Aún no se ha inicializado.
