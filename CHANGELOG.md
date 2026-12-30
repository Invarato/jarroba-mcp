# Changelog

All four packages (`@jarroba/mcp`, `@jarroba/mcp-logs`, `@jarroba/mcp-tests`, `@jarroba/mcp-calc`) share one
version number. Each release is built and published from this repository's CI, with npm provenance.

## 0.4.0 — 2026-12-30

Security release: update if you use `test_debt` on folders you did not write, `diagram_svg` with diagrams from others,
or `paste_check` to clean HAR files.

Several tools now give different results, because the old ones were wrong. Read the entries in bold if you use them in CI.

- **Security — `test_debt` could run commands from the repository it analyses.** Pointing it at an untrusted folder (from a
  zip or a shared drive, for example) could execute code through that repository's own git configuration, which the tool now
  ignores. Affects `@jarroba/mcp` and `@jarroba/mcp-tests` 0.3.2 and earlier. It now dates the committed version of each
  line; lines not committed yet have no date.
- **Security — `diagram_svg` could write active content from a JTD into the SVG.** Opening an SVG made from an untrusted JTD
  in a browser could run a script. Affects `@jarroba/mcp` 0.3.2 and earlier. Colours and numbers are now checked: a value
  that is not one falls back to the default, and `diagram_validate` says which. Render again the SVGs you made from
  diagrams you do not trust.
- **Security — the output of `paste_check` could still contain secrets.** In a HAR, the clean copy kept them in URLs (relative
  ones, app schemes and URLs encoded inside another one included), redirects, WebSocket messages and base64 bodies without a
  type, and the list of findings gave the full URL of the request; in a text, whatever came after the first 200,000 characters
  was copied unchecked. Affects `@jarroba/mcp` 0.3.2 and earlier. If you shared a HAR cleaned with those versions, revoke the
  tokens it carried.
- **Kubernetes manifests are now read the way `kubectl` reads them.** Merge keys (`<<: *anchor`) are applied, `yes`/`on` are
  booleans and `0644` is octal. Before, an inherited `privileged: true`, or `privileged: yes`, was reported as not privileged.
- GitHub Actions audit: new finding `unsupported-merge-key` when a workflow uses `<<`, which GitHub does not support.
- GitHub Actions audit also finds untrusted text inside longer expressions (`format()`, `||`, `toJSON(github.event)`), pull
  request code brought in with `gh pr checkout` or under `issue_comment`, `write-all` in a single job, reusable workflows and
  `docker://` steps that are not pinned, and composite actions (`action.yml`).
- MCP catalogue audit also reads tool titles, output schemas, `_meta` and the server `instructions`, not only descriptions.
- HTTP headers audit reads the CSP as browsers do (first duplicate wins, `script-src-elem`, `'strict-dynamic'`). New finding
  `csp-no-script-restriction`. Invalid `X-Content-Type-Options` and `X-Frame-Options` values no longer count as protection.
- Email audit: `redirect=`, an `all` that is not last, exactly 10 SPF lookups, ARC comments and several DKIM signatures no
  longer give wrong findings. A misspelled DMARC policy (`p=rejct`) is now reported.
- `saml_audit`: a signed Response now covers its Assertion (it was reported as a wrapping attack), every Assertion must be
  covered, requests are no longer asked for expiry or audience, and Redirect signatures are read from the URL. New findings
  `unsigned-request` and `encrypted-assertion`.
- **`cron_next` was wrong in two ways.** It ignored `tz`, and with both a day of month and a day of week it required the two
  (`0 0 1 * 1`), when Unix cron runs on either. It now uses the same engine as the web tool: time zones, clock changes,
  `localTimes`, warnings, and the `unix`, `github`, `quartz`, `spring` and `aws` dialects. An unknown time zone is an error.
- **`timestamp_convert` read milliseconds as seconds** and turned 30 February into 2 March. It now detects s, ms, µs and ns (or
  takes `unit`), rejects dates that do not exist, reads the date inside a UUID v1/v6/v7, ULID or ObjectId, and lists other
  plausible readings of a number.
- The PostgreSQL tools (`db_*`) accept a plain-text `pg_dump` file, `COPY … FROM stdin` data included. A `COPY` they cannot
  convert is an error; it used to hang the server.
- `count_tokens`: the context window belongs to the model, so `model` (or `claudeModel`) sets it, and `contextWindowOf` says
  whose it is. It used 200,000 tokens for every Claude model; without a model it is now the current 1,000,000. For a model that
  is not in the catalogue, `contextWindow` and `contextPercent` are `null`.
- `semiconductor_carriers` counts partial ionisation and returns `ionizedFraction`: silicon with 10¹⁷ donors at 50 K has 1.7 % of
  them ionised, not 100 %.
- `calc_solve`: `(x-1)^10 = 0` no longer hangs, an identity is reported as such (`alwaysTrue`), `tan(x) = 1` no longer returns
  asymptotes, and roots that zero a denominator are left out and listed in `excluded`.
- `arithmetic_check` reads `-3²` as −9 and `2(3+4)` as 14.
- `semver_satisfies` matches node-semver on ranges, pre-releases included.
- `format_convert` keeps large numbers, `1e400` and leading zeros, resolves YAML `<<`, and reads CSV with `;` and line breaks
  inside quotes.
- `csv_diff`: without a header, an extra column in A was not compared; with two columns of the same name, both were compared
  with the first one in B.
- `regex_redos_check` no longer suggests a rewrite when the quantifier is lazy or the pattern has backreferences: it matched
  something else. `regex_test` accepts the `v` flag.
- `make_simulate` follows GNU make on built-in rules, `VPATH`, suffix rules and grouped targets. `dockerfile_cache` reads
  heredocs, wildcards and `FROM scratch` without false warnings.
- `archsim_from_pipeline` reads matrices, GitLab `<<: *anchor` inheritance, Azure conditions and environments correctly, so
  drawing, cost and time change. It lists what could not be imported in `lost`, with `jobsInFile`, `jobsDrawn` and
  `matrixCombinations`.
- `archsim_simulate`: a cache that is down is bypassed and the database takes the whole load; set `onDown: "fail"` on the cache
  for the old behaviour.
- The log tools read .NET console and Android logcat output and remove terminal colours. `log_stacktrace` follows causes in
  Python `ExceptionGroup` and Node `[cause]`, and reads Rust panics with a thread id. An access log (clf/combined) is no longer
  read as a single event.
- `receivables_aging`: a partly paid invoice keeps its remainder outstanding, and VAT or withholding columns given as amounts are
  read as such. `cash_forecast` no longer repeats tax refunds or annual taxes every quarter.
- `late_payment_interest` and `receivables_aging` include the Spanish late-payment rate for the first half of 2027, 10.90 % (BOE-A-2026-27591).
- `forecast` reads dd/mm/yyyy dates.
- `rabbit_route` accepts version `4.4`, which routes like 4.3.
- `chem_solubility`: silver salts now take into account the complexes of Ag⁺ with NH₃, CN⁻ and the salt's own halide, each with
  its source. AgCl in 0.1 M NH₃ now gives 4.9·10⁻³ M (it used to give the value for pure water). In 0.01 M NaCl it dissolves
  about 39 times more than before. It also says when another salt of the same cation would precipitate.
- **`kg_validate`: `conforms` can now be `null`.** It used to answer `true` when it had skipped constraints it did not
  support, when a check failed, or when the data had no shapes at all. Now those are listed in `unchecked`, `checked` counts
  the constraints evaluated, and `conforms` is `true` only if everything was checked.
- **`kg_validate` now covers SHACL Core** (it knew 11 constraints with `sh:targetClass`): every target, compound paths,
  `sh:or`/`and`/`not`/`xone`, `sh:node`, `sh:closed`, `sh:hasValue`, qualified shapes, comparisons between properties and
  language constraints. It matches 96 of the 98 W3C core tests (one uses an unknown `sh:` term, which it reports; the other writes a
  boolean as `1`, which the RDF parser turns into `true`).
- **`ml_triage` no longer rewards memorising.** If several rows belong to the same entity it validates by groups, and if the
  rows are ordered in time it trains on the past and tests on what follows; `validation` and a warning say so. It also
  warns when a numeric target looks like classes (0/1/2), and reads European numbers (`1.234,5`) by column.
- `document_hygiene` also reports hidden text, embedded files (it does not open them), values cached from other workbooks,
  macros, and any part it could not check, in .docx and .xlsx.
- `api_breaking_changes` now compares request and response schemas at any depth (`allOf`, nested objects, limits, `null`)
  and the security requirements, global ones included. **Specifications it used to call compatible may now be breaking**,
  so a CI check built on it can start failing: those changes were already breaking clients. It also stops reporting some
  changes that break nothing, such as renaming a path parameter or adding an alternative way to authenticate. Existing rule
  ids and fields are unchanged; there are new rule ids, and `alsoIn` lists the other operations with the same change.
- `api_collection_convert` and `api_code_generate` keep the request as `curl` would send it (glued flags, `--json`,
  `--data-urlencode`, `$'…'`, the Windows copy from Chrome), and keep the authentication declared in an OpenAPI document or
  a Postman collection or folder, or say that they could not translate it.
- `automata_from_regex` warns when a `+` could mean union, as many textbooks write it (`(a+b)*abb`): it still reads it as
  "one or more", and `note` gives the same expression with `|`. `λ` is now read as the empty word, like `ε`, there and in
  `cyk_parse`.
- `hamming_check` reported "no error" when the syndrome pointed outside the word, which happens with some double errors
  (1 in 3 with 6 data bits). It now says `hasError` and `uncorrectable`.
- `cidr_info` and `cidr_vlsm` take an optional `cloud` (`aws`, `azure`, `gcp`) and count the addresses each one reserves.
  `cidr_info` also warns about octets with leading zeros, which other programs read as octal.
- `api_code_generate` and `api_collection_convert` send a GraphQL request as the JSON servers expect (`{"query": …}`), with
  its variables and operation name; the variables used to be glued to the query as a comment. Default names and the comments
  inside the generated code are now in English instead of Spanish.
- OpenAPI documents in YAML that inherit with `<<: *anchor` are now read with what they inherit. `api_breaking_changes` used
  to ignore it, and could report no changes when an inherited parameter or security requirement had changed.
- `document_hygiene` reported an .xlsx written by other programs (openpyxl, for example) as clean when it had a very hidden
  sheet with data. It now finds it, and also `hidden="true"`, comments under `xl/comments/` and prefixed XML tags.
- `pension_base`: the monthly pension is capped at the maximum pension of the retirement year (from 2026), with
  `uncappedMonthlyPension`, `capped`, `maximumPension` and a warning when that year's maximum is not published yet.
- `count_tokens`: `claudeModel` picks the factor measured for each Claude model (21 measured; Mythos counts ~19 % fewer
  tokens, Claude 4 and 3.5 Haiku ~40 % fewer than the current ones). API ids with a date or `-latest` are recognised.
- The database tools now run on PostgreSQL 19 (PGlite 0.6.3, was PostgreSQL 18), the same engine as the web. Queries that
  need it, such as `lag(x) IGNORE NULLS`, now run.
- Secret detection (`paste_check`, `log_lint` and the other tools that share it) recognises credentials it used to miss:
  current GitHub App tokens, new Gemini keys, Cloudflare, Supabase, Vercel and Vault, among others.
- `agent_config_audit` also reads Gemini hooks, Cursor's `hooks.json` and `devcontainer.json`, and flags instructions that
  run a script from a hidden folder. `actions_audit`: new rule `dangerous-checkout`.
- Kubernetes 1.38 in `k8s_manifest_check` (now the default), with its Pod Security changes. 1.33, out of support, is gone.
- Log tools: nginx and Apache error logs, and Go, Redis, klog, zap, Caddy, MongoDB, CLEF and docker compose logs, no longer
  end up dated in 1970 or as a single event.
- `ml_triage` no longer loses rows, or the whole file, over a stray quote in the middle of a CSV field.
- `mermaid_validate` runs on Mermaid 13. Practices, cloud prices, inflation and model catalogues refreshed.

## 0.3.2 — 2026-11-24

- Six new tools on engines that already power the web:
  - `checksum` (`core`): the CRCs of the reveng catalogue, Adler-32 and Fletcher-16, custom Rocksoft parameters, and which
    algorithm gives a value you have — also with the bytes swapped, as Modbus sends it.
  - `arithmetic_check` (`ai`): recalculates every operation written with "=" in a text and says which are wrong and what
    they should say, with real-life percentages and decimal comma or point.
  - `document_hygiene` (`security`): what a .docx or .xlsx still contains before it is sent out — tracked changes, comments,
    very hidden sheets, pivot caches, hidden rows with data, metadata. Reads the file by path.
  - `late_payment_interest` and `receivables_aging` (`business`): Spanish statutory late-payment interest (Ley 3/2004)
    stretch by stretch at each half-year's official rate plus collection costs, and aging, DSO and average collection
    period from an invoices CSV.
  - `market_basket` (`ml`): frequent itemsets and association rules with lift, from baskets or order lines.

- New tool `ml_triage` (new domain `ml`): a CSV triaged before training — task (binary classification or regression),
  imbalance, constant and identifier columns, gaps, high-cardinality categories and leaks, and four models scored with
  seeded cross-validation next to the majority-class or mean baseline, saying when none beats it. When two models'
  mean ± std ranges overlap it recommends the simpler one (`tiesWith` names the other). Reads the file by path.

- New tools `os_schedule`, `os_page_replace`, `os_banker`, `automata_from_regex` and `cyk_parse` (new domain `cs`):
  operating-systems and automata coursework solved like the textbook — CPU scheduling Gantt charts and times (7
  algorithms), page replacement with both fault-counting conventions, the banker's algorithm and deadlock detection,
  regex to Thompson NFA, DFA and minimal DFA, and the CYK table — checked against the published solutions, each with a
  link that replays it step by step.

- New tools `business_days` and `legal_deadline` (new domain `dates`): working days between two dates, or N working days
  ahead, with the official holidays of Spain by region (including the ones moved to Monday) and six more countries, naming
  every day skipped; and the last day of a Spanish administrative (Ley 39/2015) or court (LEC/LOPJ, with the 2025 reform of
  non-business days) deadline, with the articles applied.

- `api_collection_convert` and `api_breaking_changes` answer entirely in English: conversion errors and warnings, each
  change's detail and reason, and the Markdown report used to come out partly in Spanish. Breaking-change ids are now a
  closed list, so a new rule cannot ship without its English id.

## 0.3.1 — 2026-11-13

- New tool `forecast` (new domain `forecast`): a time series forecast with intervals, where Holt-Winters, automatic
  ARIMA/SARIMA and the two naive baselines are all backtested with a rolling origin — it says whether any model really
  beats the naive forecast and how much of the promised interval coverage was achieved, plus anomalies and a likely
  level shift. Daily series can take official holidays (Spain by region, other countries) or your own dates.
- New tools `llm_memory` (does a language model fit a GPU: weights by quantization, KV cache, the longest context that
  fits and the decode speed ceiling; mixture-of-experts aware) and `semantic_cache_threshold` (a semantic cache's
  similarity threshold from question pairs measured with your own embedding model, with a link that loads the curve
  into the Architecture Simulator's LLM gateway).
- `archsim_simulate` reports the LLM gateway's wrong answers served from a semantic cache and the traffic sent to the
  fallback model, when there is any.
- New tool `code_smells`: eight code smells in JavaScript or TypeScript (long function, long parameter list,
  conditional on type, message chain, large class, feature envy, duplicated code, global instance), each with its lines,
  Fowler's refactoring, the design pattern that usually resolves it and a `practice_check` entry on when not to refactor.
  Tolerates half-written code and reads by path.
- New tools for business in Spain: `work_calendar` (the yearly work calendar of a workplace with the BOE public
  holidays, squared with the annual hours of the collective agreement), `shift_validate` (a pasted rota checked against
  the Workers' Statute: rest between shifts, weekly rest, daily hours, night work) and `cash_forecast` (13-week cash
  forecast from a Norma 43 or CSV bank statement; reads it from a file so it never enters the conversation).
- New tools `archsim_from_terraform` (Terraform / OpenTofu turned into an architecture with each resource's cloud
  technology and price, simulated) and `archsim_from_pipeline` (a GitHub Actions, Azure Pipelines, GitLab CI or
  declarative Jenkins pipeline simulated as CI/CD: lead time, waiting for a runner, cost, DORA level).
- `work_calendar`: `region` is optional (national holidays only); `shift_validate`: per-person contracted hours and
  minors (`people`), with the rules for minors and the yearly overtime cap.
- The domain `payroll` becomes `business` (it now holds those three and `pension_base`); `payroll` still works as an
  alias in `JARROBA_MCP_DOMAINS`.
- The database engines load 0.02 MB instead of 0.52 MB (they no longer pull in Angular).
- MCP TypeScript SDK 2.4.0 (was 2.3.1). The tools that already existed announce and answer exactly as in 0.3.0.

## 0.3.0 — 2026-10-26

- `prompt_review` understands prompts in English (a prompt that did say what to do when the model does not know was
  flagged as an error), reviews task briefs for agents with `kind: "task"` (deliverable, where to look, how to verify,
  what not to touch), flags an expert persona used to buy accuracy, shouting in capitals and long prompts with no
  structure, and every finding says what to fix and which dated practice backs it (an id for `practice_check`).
  **Breaking:** findings now come as `{code, level, fix, details, practice}` in English instead of internal Spanish ids.
- New MCP prompt `write_prompt`: a fixed method to write a system prompt or a task brief — ask what is missing, draft,
  review with `prompt_review`, check the techniques with `practice_check`, deliver with what changed.
- `diagram_render` also measures the rendered diagram (`measure`, on by default): overlapping nodes and labels cut short,
  with the JTD ids, plus every node box in a JSON next to the image.
- New tool `pension_base` (new domain `payroll`): the regulatory base of a Spanish retirement pension from the monthly
  contribution bases — both systems while they coexist, gaps, CPI update — with the percentage and the monthly pension.
- New tools `maven_plan` and `gradle_plan`: what `mvn <command>` would actually run in a project (module by module, phase
  by phase, goal by goal, and where each goal comes from), for Maven 3 and 4, with a review of the pom; and the task
  order and status from the output of `./gradlew <tasks> --dry-run`.
- Examples: a minimal MCP server with the SDK v2 in TypeScript and Python, and a check that connects with a client of
  each protocol era (`mcp/examples/sdk2-two-eras`), run by CI against both and against this server.

## 0.2.0 — 2026-10-23

- Built on the MCP TypeScript SDK **v2** (`@modelcontextprotocol/server`, with zod 4) instead of v1
  (`@modelcontextprotocol/sdk`). The servers now speak **both** protocol eras over stdio: the 2025 `initialize`
  handshake that today's clients use (2025-11-25 and earlier, unchanged), and the stateless **2026-07-28** revision
  (`server/discover`). The test suite runs a client of each era against the same server.
- Tools, names, descriptions and annotations are unchanged. Input schemas change shape as the SDK v2 generates
  them: no `additionalProperties: false` (unknown arguments are still dropped, as before), no
  `execution.taskSupport`, and the few `$ref`s are now written in place. Context cost goes down slightly (~1 %).
- Lighter install: `@jarroba/mcp` goes from 109 runtime packages to 17. The v1 SDK brought an HTTP server stack
  that a stdio server never used.

## 0.1.11 — 2026-10-21

- Tested on Linux, Windows and macOS with Node 22 and 24, plus a conformance check with the official MCP Inspector.
  The packages now declare `engines: node >=22`.
- `test_debt` on Windows: paths are reported with `/`, and test files in every language are recognised (it found
  only 3 of 5 languages there).
- `diagram_render` can write an `.svg` as well as a `.png`.
- GitHub Releases now carry the four packages exactly as npm serves them, with a Sigstore attestation:
  `gh attestation verify jarroba-mcp-0.1.11.tgz -R Invarato/jarroba-mcp`.
- Repository: `CONTRIBUTING.md`, issue templates, OpenSSF Scorecard and the OpenSSF Best Practices badge.

## 0.1.10 — 2026-10-18

- New tools: `sns_filter` (does an AWS SNS filter policy let a message through), `log_distinguish`, `csv_diff`.
- `rabbit_route` takes the RabbitMQ line (`version`: 4.0 or 4.3), now calibrated against real brokers.
- `access_check` evaluates AWS `Condition` blocks with `requestContext`; its trace is fully in English.
- `k8s_manifest_check` adds reliability checks in the style of kube-score; `headers_audit` adds an A+…F grade;
  `practice_check` adds `alsoConsider` when it does find matches.
- `mcp_catalog_audit` and the five `api_*` tools now answer in English (some answers were in Spanish).
- `spreadsheet_audit` is annotated as what it is: it reads a file by path (`openWorldHint: true`).
- `@modelcontextprotocol/sdk` raised to ^1.32.1. `SECURITY.md` with private vulnerability reporting.

## 0.1.9 — 2026-10-09

- New tools: `rabbit_route`, `kafka_partition`, `kafka_assign`, and solution chemistry: `chem_ph`,
  `chem_titration`, `chem_solubility` (every constant with its citation).
- `cedar_check` validates entities against the schema (`entityErrors`).
- `practice_check` gains `area` (list an area's entries) and returns `nearest` candidates when nothing matches.
- `serverInfo` reports the package version (it was a fixed `0.2.0`).

## 0.1.8 — 2026-10-02

- First release built and published from this public repository (npm trusted publishing, staged with 2FA).
- No internal comments or machine paths in the published bundles (0.1.7 and earlier had them; deprecated).
