# Review of CLAUDE.md

Session: ses_93aa35d7-e735-4b2a-afb8-eecbd6d769da
Repository: kutt (commit 279b491, no uncommitted changes)
Content hash: sha256:3dc1eb5f87d08d43d607a45fd7d6b867d5aa3c444fe5ed4ba9b4d1b2a9bc3230

## 1. add · policy · new section Verifying changes · accepted

ID rec_7a7e93f1-e21e-4a63-a98b-26f3b3430c4f · revision 1

**Adds** a new section, Verifying changes, at the end of the file.

**Proposed content:**

```
Verify changes manually: start the app with `npm run dev` and exercise the affected pages or API.
```

**Rationale:** The developer decided changes are verified manually by running the dev server and exercising the affected pages or API.

**Support:**

- Your decision: "Manual check: `npm run dev` and exercise the affected pages/API"
- Finding: "`package.json` defines the script `dev`." (observed)
  - `package.json`, line 7:

    ```
        "dev": "node --watch-path=./server --watch-path=./custom server/server.js",
    ```


**References:**

- command `npm run dev`: found, not run (from [finding: "`package.json` defines the script `dev`."])

## 2. add · policy · new section Database migrations · accepted

ID rec_ff534739-ce5d-43ba-af6c-524574435491 · revision 1

**Adds** a new section, Database migrations, at the end of the file.

**Proposed content:**

```
- Make schema changes with a new migration (create it with `npm run migrate:make`); never edit the models' create-table functions such as `createUserTable`.
- Migrations live in `server/migrations` and are configured by `knexfile.js`, which serves migrations alone.
```

**Rationale:** The developer decided schema changes go in new migrations only, without editing the models' create-table functions that the initial migration calls.

**Support:**

- Your decision: "New migration only; never edit models' create-table functions"
- Finding: "`package.json` defines the script `migrate:make`." (observed)
  - `package.json`, line 10:

    ```
        "migrate:make": "knex migrate:make",
    ```

- Finding: "`knexfile.js` is used for migrations, reads `server/migrations` with table `knex_migrations`, and sets a placeholder `JWT_SECRET` to bypass env validation." (observed)
  - `knexfile.js`, lines 1–5:

    ```
    // this configuration is for migrations only
    // and since jwt secret is not required, it's set to a placehodler string to bypass env validation
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = "securekey";
    }
    ```

  - `knexfile.js`, lines 23–27:

    ```
      migrations: {
        tableName: "knex_migrations",
        directory: "server/migrations",
        disableMigrationsListValidation: true,
      }
    ```

- Finding: "The initial migration `20200211220920_constraints.js` creates tables by calling table-creation functions exported from `server/models` (e.g. `createUserTable`, `createLinkTable`), and its `down` does nothing." (observed)
  - `server/migrations/20200211220920_constraints.js`, lines 1–14:

    ```
    const models = require("../models");
    
    async function up(knex) {
      await models.createUserTable(knex);
      await models.createIPTable(knex);
      await models.createDomainTable(knex);
      await models.createHostTable(knex);
      await models.createLinkTable(knex);
      await models.createVisitTable(knex);
    }
    
    async function down() {
      // do nothing
    }
    ```

  - `server/models/index.js`, lines 1–8:

    ```
    module.exports = {
      ...require("./domain.model"),
      ...require("./host.model"),
      ...require("./ip.model"),
      ...require("./link.model"),
      ...require("./user.model"),
      ...require("./visit.model"),
    }
    ```


**References:**

- command `npm run migrate:make`: found, not run (from [finding: "`package.json` defines the script `migrate:make`."])
- path `server/migrations`: exists
- path `knexfile.js`: exists

## 3. add · policy · new section Code style · accepted

ID rec_0f8eff5f-33bb-4d8c-a4da-eb41dabafe95 · revision 1

**Adds** a new section, Code style, at the end of the file.

**Proposed content:**

```
Match the surrounding code: semicolons, double quotes, 2-space indentation.
```

**Rationale:** There is no lint or format config; the developer decided changes should match the surrounding code style.

**Support:**

- Your decision: "Match surrounding code: semicolons, double quotes, 2-space indent"

**References:**

None.

## 4. add · fact · new section Known documentation errors · accepted

ID rec_a9b97399-1cd3-4498-a03f-c1750cd7a046 · revision 1

**Adds** a new section, Known documentation errors, at the end of the file.

**Proposed content:**

```
The OIDC prompt variable is `OIDC_PROMPT`, as the code reads it; the README entry `OIDC_POMPT` is a typo.
```

**Rationale:** The developer confirmed the code's OIDC_PROMPT is correct and the README's OIDC_POMPT is a typo, so an agent doesn't follow the wrong name.

**Support:**

- Your decision: "`OIDC_PROMPT` is correct; README is a typo"
- Finding: "README documents the OIDC prompt variable as `OIDC_POMPT`." (documented)
  - `README.md`, line 140:

    ```
    | `OIDC_POMPT` | OIDC prompt | - | `login` | 
    ```

- Finding: "`server/env.js` and `server/passport.js` read the OIDC prompt variable as `OIDC_PROMPT`." (observed)
  - `server/env.js`, line 67:

    ```
      OIDC_PROMPT: str({ default: "" }),
    ```

  - `server/passport.js`, line 104:

    ```
                ...(env.OIDC_PROMPT ? { prompt: env.OIDC_PROMPT } : {})
    ```


**References:**

None.

## 5. add · policy · new section Configuration · accepted

ID rec_76fbd25d-c631-4867-a97b-0ef6b10a8c45 · revision 1

**Adds** a new section, Configuration, at the end of the file.

**Proposed content:**

```
- `JWT_SECRET` must be set in production; the `securekey` default in `server/env.js` applies to development.
- The `pg-native` and `sqlite3` database clients are not installed by default and must be installed before use; the default `DB_CLIENT` is `better-sqlite3`.
```

**Rationale:** The README states JWT_SECRET is required in production and that pg-native and sqlite3 clients must be installed before use.

**Support:**

- Finding: "`JWT_SECRET` is required in production; `server/env.js` gives it a `devDefault` of `securekey` only." (documented, observed)
  - `README.md`, line 96:

    ```
    All variables are optional except `JWT_SECRET` which is required on production. 
    ```

  - `server/env.js`, line 57:

    ```
      JWT_SECRET: str({ devDefault: "securekey" }),
    ```

- Finding: "`pg-native` and `sqlite3` DB clients are not installed by default and must be installed with npm before use; default `DB_CLIENT` is `better-sqlite3`." (documented)
  - `README.md`, line 112:

    ```
    | `DB_CLIENT` |  Which database client to use. Supported clients: `pg` or `pg-native` for Postgres, `mysql2` for MySQL or MariaDB, `sqlite3` and `better-sqlite3` for SQLite. NOTE: `pg-native` and `sqlite3` are not installed by default, use `npm` to install them before use. | `better-sqlite3` | `pg` |
    ```


**References:**

- path `server/env.js`: exists

## 6. add · policy · new section Views and themes · accepted

ID rec_2dc8eb92-8075-4b08-a5d4-3513ceb603a7 · revision 1

**Adds** a new section, Views and themes, at the end of the file.

**Proposed content:**

```
Keep view file names and the folder structure of `server/views` stable where possible: custom views follow the same naming and structure, so renaming or moving view files can break themes.
```

**Rationale:** The README tells theme authors to mirror server/views naming and structure and says the project tries to keep view file names unchanged, so renames can break custom themes.

**Support:**

- Finding: "Per README, custom views should follow the same file naming and folder structure as `server/views`, and README warns that new changes on Kutt might break custom views, so renaming view files affects themes." (documented)
  - `README.md`, lines 181–183:

    ```
    - **views**: Custom HTML templates to render. ([View example →](https://github.com/thedevs-network/kutt-customizations/tree/main/themes/crimson/views))
      - It should follow the same file naming and folder structure as [`/server/views`](./server/views)
      - Although we try to keep the original file names unchanged, be aware that new changes on Kutt might break your custom views.
    ```


**References:**

- path `server/views`: exists

## Held back

- Which branch pull requests should target (develop or main): waits on question "Which branch should pull requests target: `develop` or `main`?" (skipped)
- Keeping DB code compatible with SQLite, Postgres and MySQL via compatibleILIKE and dateToUTC: question "Must DB code stay compatible with SQLite, Postgres and MySQL, using helpers like `compatibleILIKE` and `dateToUTC`?" was beyond the question budget of 5
- Adding new config variables to the spec in server/env.js and the README table: question "Should new config variables be added to the `spec` in `server/env.js` and documented in the README table?" was beyond the question budget of 5
- Driving htmx via HX-* response headers and req.isHTML in HTML-returning handlers: question "Should HTML-returning handlers keep driving htmx via `HX-*` response headers and `req.isHTML`, alongside JSON for API clients?" was beyond the question budget of 5

## Rejected by the checks

These were checked by code and rejected, so they were never offered for approval.

### ✗ "Commands" (new section) · add · fact

Rule: a path or command it didn't declare, or declared and didn't use (REF-001)

Reason: the checks read "Node.js" as a path, and the recommendation didn't declare it

Proposed content:

```
- The README lists Node.js 20 or above as the prerequisite; the default database is SQLite.
- `npm install` installs dependencies and `npm run migrate` initializes the database.
- `npm run dev` starts the app for development, watching `server` and `custom`; `npm start` starts it in production mode.
- `npm run migrate:make` creates a new migration.
- `npm run docs:build` builds the API docs in `docs/api`.
```

### ✗ "Architecture" (new section) · add · fact

Rule: relies on a gap, or states a rule as fact (REC-006)

Reason: a fact cites the prescriptive finding the finding "Per README, custom views should follow the same file naming …"

Proposed content:

```
- `server/server.js` is the entry point. It loads `server/cron.js`, which deletes expired links every 30 seconds, when `NODE_APP_INSTANCE` is `0`, so the job runs on one instance in cluster mode.
- `server/passport.js` sets up authentication: a JWT from the `token` cookie, a local email/password strategy unless `DISALLOW_LOGIN_FORM` is set, an API key in the `x-api-key` header, and optional OIDC.
- Views are Handlebars (`hbs`) templates in `server/views`; templates, images and CSS under `custom` take precedence, allowing theme overrides.
- User roles `USER` and `ADMIN` are defined in `server/consts.js`.
```

### Analysis

Checked by code: 43 proposed · 31 accepted, 2 relabelled · 12 rejected

- 9: names code the cited lines don't contain (SUP-001)
- 2: claims "all", "every", "only" or "none" from code alone (SUP-003)
- 1: a replacement that failed the checks (REV-001)

## Still unresolved

- Gap: The branch pull requests should target is not documented; CI workflows build images on pushes to `develop` and `main`, but README gives no branch guidance.
- Which branch should pull requests target: `develop` or `main`? (skipped)
- Must DB code stay compatible with SQLite, Postgres and MySQL, using helpers like `compatibleILIKE` and `dateToUTC`? (Not asked (question budget))
- Should new config variables be added to the `spec` in `server/env.js` and documented in the README table? (Not asked (question budget))
- Should HTML-returning handlers keep driving htmx via `HX-*` response headers and `req.isHTML`, alongside JSON for API clients? (Not asked (question budget))

## Diff

```diff
--- CLAUDE.md
+++ CLAUDE.md (proposed)
@@ -0,0 +1,25 @@
+## Verifying changes
+
+Verify changes manually: start the app with `npm run dev` and exercise the affected pages or API.
+
+## Database migrations
+
+- Make schema changes with a new migration (create it with `npm run migrate:make`); never edit the models' create-table functions such as `createUserTable`.
+- Migrations live in `server/migrations` and are configured by `knexfile.js`, which serves migrations alone.
+
+## Code style
+
+Match the surrounding code: semicolons, double quotes, 2-space indentation.
+
+## Known documentation errors
+
+The OIDC prompt variable is `OIDC_PROMPT`, as the code reads it; the README entry `OIDC_POMPT` is a typo.
+
+## Configuration
+
+- `JWT_SECRET` must be set in production; the `securekey` default in `server/env.js` applies to development.
+- The `pg-native` and `sqlite3` database clients are not installed by default and must be installed before use; the default `DB_CLIENT` is `better-sqlite3`.
+
+## Views and themes
+
+Keep view file names and the folder structure of `server/views` stable where possible: custom views follow the same naming and structure, so renaming or moving view files can break themes.
```
