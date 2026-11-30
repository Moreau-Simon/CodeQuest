---
name: contrat-api
description: Règles de CodeQuest pour créer ou modifier un endpoint REST, un événement WebSocket ou le contrat OpenAPI. À utiliser dès qu'on touche un controller NestJS, le temps réel, contracts/openapi.yaml ou les types web générés.
user-invocable: false
paths: "apps/api/src/modules/**/*.controller.ts, apps/api/src/realtime/**, specs/**/contracts/**, apps/web/src/services/api-types.ts"
---

Le contrat fait foi : `specs/001-codequest-platform/contracts/openapi.yaml`
(+ `websocket-events.md`, `runner-job.md`, `assets-service.md`).

1. Modifie d'abord le contrat, puis écris le test de contrat qui échoue
   (`apps/api/test/contract/<domaine>.contract.spec.ts`), puis implémente.
2. Routes sous `/api/v1`, protégées par `@RequirePermissions(...)` : le RBAC refuse par défaut.
3. Toute route mutante rejouable (achat, soumission) accepte une `Idempotency-Key`.
4. Aucune réponse ne contient tests cachés, solution de référence, graine d'assets ou secret.
   Ajoute une assertion de non-fuite quand la route touche un défi.
5. Régénère les types : `pnpm --filter @codequest/web generate:types`. Ne modifie jamais
   `apps/web/src/services/api-types.ts` à la main.
6. Un événement temps réel ajouté : constante dans `realtime.constants.ts` (pas dans un module
   qui charge `env`), documentée dans `websocket-events.md`.
7. Signale dans la PR que `contracts/` est modifié : deux approbations sont requises.
