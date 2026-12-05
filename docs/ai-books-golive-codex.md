# Create with AI go-live: brief for Codex

Leoncio approved two things on **Dec 5, 2026 at 12:56 PM ET**:
1. the AWS steps in `docs/ai-books-aws-setup.md`
2. merging kdpen PR #7 (`feat/ai-books-backend`) and shipping it to puzzles.booktol.com

You run this from Leoncio's Mac only after he pastes his approval line into the Codex thread himself.
Grok Bot prepared these files and ran none of the steps.

- **Brief:** `~/Downloads/booktol-work/ai-golive/codex-brief.md` (this file; also `docs/ai-books-golive-codex.md` in kdpen)
- **Package:** `~/Downloads/booktol-work/ai-golive/package/`. `versions.env` in the package holds:
  - `BASE_SHA`: live main
  - `HEAD_SHA`: PR head
  - `EXPECTED_TREE`: the git tree main must have after the merge
- **Host:** `ubuntu@107.23.119.251`, SSH key: the Dec 1 deploy key. The app is `puzzles-web` on port 3090, files under `/var/www/puzzles-web`.

## Rules
- **Never** set `BOOKTOL_ALLOW_*` or `BOOKTOL_RELEASE_APPROVED`, anywhere. Never run the kdp-create `golive.sh` or any other deploy script.
- **If any step fails, stop and report the output to Leoncio. Don't improvise**: no other commands, no retries with
  different flags, no wider IAM permissions, no manual file edits on the host.
- Never print, paste or commit secrets:
  - not the env file values, keys, tokens, or Leoncio's email
  - not `/proc/*/environ`
  - not the IMDS `iam/security-credentials/` path
  - Account ids and role names are fine to report.
- Pictures (Stability) are **not** part of this launch. Don't add the Stability statement, and don't set `AI_IMAGES_ENABLED`.
- Only the changes listed here. No other AWS resources, no billing or plan changes, no other repo changes.

## 1. Read-only checks (change nothing)
1. **Which account and role the host uses.** It is in account `183332682200` or `820242925427`. Find which one:
   - With each Mac AWS profile, run `aws sts get-caller-identity --query Account`.
   - Then run `aws ec2 describe-instances --region us-east-1 --filters Name=ip-address,Values=107.23.119.251 --query 'Reservations[].Instances[].[InstanceId,IamInstanceProfile.Arn]'`.
   - The account that returns the instance is **the account**. Every later step uses it.
   - If the instance isn't in us-east-1, try the other Regions that profile uses. If neither account has it, stop.
2. **From the host:** `cd ~/Downloads/booktol-work/ai-golive/package && HOST=ubuntu@107.23.119.251 KEY_PATH=<Dec 1 key> bash ship.sh check`.
   - It reports:
     - the pinned Node
     - that the live release matches main `BASE_SHA` for every file PR #7 changes
     - the env-file names (counts only)
     - the instance profile ARN from IMDS (`iam/info` only)
   - Expected: `CHECK OK`. It lists `BEDROCK_DISABLED` as an override line; that is normal, step 6 removes it.
   - It must show **0 AWS key lines**; if not, stop.
3. **If a role exists**, see what it already allows:
   - `aws iam get-instance-profile --instance-profile-name <name> --query 'InstanceProfile.Roles[].RoleName'`
   - `aws iam list-attached-role-policies --role-name <role>`
   - `aws iam list-role-policies --role-name <role>`
   - Report anything broader than Bedrock InvokeModel; don't change it.
4. **Model access** in the account, us-east-1:
   - `aws bedrock get-inference-profile --region us-east-1 --inference-profile-identifier global.anthropic.claude-haiku-5-5 --query '[inferenceProfileArn,status,models[].modelArn]'`
   - Run the same for `global.anthropic.claude-sonnet-5-5`.
   - If your CLI has it, also run `aws bedrock get-foundation-model-availability --region us-east-1 --model-id anthropic.claude-haiku-5-5` (and the Sonnet id). Report the agreement, authorization and entitlement fields.
   - The `models[].modelArn` list gives the **exact foundation-model ids** (with any version suffix) for step 2.
   - The mystery-maker Bedrock test already worked, so Sonnet access probably exists. Confirm it's in *this* account.
5. **Existing budgets:** `aws budgets describe-budgets --account-id <ACCOUNT_ID> --query 'Budgets[].BudgetName'`. If `booktol-bedrock-monthly` exists, don't create a second one; report it.

## 2. IAM: least-privilege `bedrock:InvokeModel` on the instance role
- Start from `package/iam-policy-text.json`, which is the three-part policy for Global cross-Region inference:
  1. the global profiles in the source Region, us-east-1
  2. the foundation models in us-east-1 through those profiles
  3. the Region-less `arn:aws:bedrock:::foundation-model/...` models, with `aws:RequestedRegion = unspecified`
- **Verify the ARN format** against AWS's current "Global cross-Region inference" IAM page
  (https://docs.aws.amazon.com/bedrock/latest/userguide/global-cross-region-inference.html) before applying.
- Replace the model ids with the exact ones from step 1.4, and `<ACCOUNT_ID>` with the account. Write the filled-in copy to `/tmp` on the Mac, not the repo.
- Only `bedrock:InvokeModel`. Converse uses it. No `bedrock:*`, no streaming, no Marketplace actions.
- **Instance has a role:** `aws iam put-role-policy --role-name <role> --policy-name puzzles-web-bedrock-invoke --policy-document file:///tmp/<file>.json`.
- **No instance profile** (`NONE attached` in step 1.2): create one, **and say so in your report**:
  - role `puzzles-web-bedrock` with an EC2 trust policy
  - the inline policy above
  - instance profile `puzzles-web-bedrock` containing that role
  - `aws ec2 associate-iam-instance-profile --instance-id <id> --iam-instance-profile Name=puzzles-web-bedrock`
  - Don't replace or detach an existing profile.
- Wait about 30 s, then rerun `bash ship.sh check`. The instance profile line must show the role.

## 3. Haiku 5.5 model access
- If step 1.4 or the step 5 smoke test shows Haiku 5.5 (or Sonnet 5.5) isn't usable yet, enable it in the account, us-east-1.
  - Anthropic models need a one-time use-case form per account. If your CLI can submit it non-interactively with
    details Leoncio already gave, say exactly what you'd submit and wait for his yes.
  - **If the form needs Leoncio in the console (Bedrock → Model catalog → Claude Haiku 5.5), stop and tell him.**
    He completes it, then you continue from step 5.
- Don't accept other models' terms (no Stability for this launch).

## 4. $150/month AWS Budget (in the account above)
- Get Leoncio's email from the account itself, for example `aws account get-primary-email --account-id <ACCOUNT_ID>`, or the
  account contact from AWS Organizations.
  - If neither works, ask Leoncio to type it into the Codex thread.
  - Use it only in the command. Never write it to the repo, the package or a log you share.
- Use the CLI command in `docs/ai-books-aws-setup.md` §4:
  - budget `booktol-bedrock-monthly`, COST, MONTHLY, $150, Service = Amazon Bedrock
  - alerts at 50%, 80% and 100% ACTUAL, and 100% FORECASTED, all to that email
- If `CostFilters` is rejected, use the equivalent `FilterExpression` (`Dimensions` `SERVICE` = `Amazon Bedrock`).
  Make no other change.
- Confirm with `aws budgets describe-notifications-for-budget`. Leoncio must confirm the AWS subscription emails if AWS sends any.

## 5. Bedrock smoke test from the host (instance role only)
- Run `HOST=... KEY_PATH=... bash ship.sh smoke`.
- It runs the live release's Bedrock SDK in a clean environment, with `env -i` and the AWS config files set to `/dev/null`,
  so only the instance role can be used.
- It sends one Converse call to each of `global.anthropic.claude-haiku-5-5` and `global.anthropic.claude-sonnet-5-5`:
  prompt "Reply with the single word OK.", `maxTokens` 16. That's a fraction of a cent.
- Expect two `SMOKE OK` lines and `SMOKE OK` at the end. On `SMOKE FAIL`, stop and report the line:
  - `AccessDeniedException` means policy or model access (steps 2/3)
  - `ResourceNotFound` / `ValidationException` means the model id or Region

## 6. Merge PR #7, then deploy
a. **Merge:**
   - `gh pr view 7 -R leonciocast/kdpen --json headRefOid,isDraft,mergeable,statusCheckRollup`
   - `headRefOid` must equal `HEAD_SHA` in `versions.env`; if not, stop (the package is for another head).
   - Then `gh pr ready 7 -R leonciocast/kdpen` and `gh pr merge 7 -R leonciocast/kdpen --squash`.
   - If the merge is blocked (conflicts, required checks), stop.

b. **Deploy:** `HOST=... KEY_PATH=... bash ship.sh deploy`. Same pattern as this morning's packages, using the release folders:
   1. `ship.sh` refuses unless PR #7 is MERGED **and** main's tree equals `EXPECTED_TREE`, so nothing else rides along.
   2. On the host, `remote.sh deploy` checks the pinned Node and rsync, then checks the live release still matches
      `BASE_SHA` for all modified files and that none of the new files exist. If either fails, it aborts with no change.
   3. New release `releases/<ts>-ai`:
      - a copy of the live release plus **only PR #7's changed files** (checksummed)
      - `npm ci` and the build with the pinned Node
      - A failed build changes nothing live.
   4. It backs up the unit file and `shared/.env` into `shared/backup-ai-golive-<ts>` (mode 700), then:
      - removes the AI/AWS override lines (`BEDROCK_DISABLED` …) from the env file, because systemd lets the env file override the unit
      - creates `shared/ai-usage`
      - switches `current`, installs the new unit (AI on, instance role, pictures off) and restarts
   5. Checks, local and https:
      - the running build id
      - the unit environment (`BEDROCK_DISABLED=0`, `BEDROCK_USE_INSTANCE_ROLE=1`, `AI_IMAGES_ENABLED=0`, Regions)
      - the env file sets none of those names
      - `/sudoku`, `/word-search` and `/cross-word` return 303 to booktol.com sign-in
      - `/api/mystery/status` and `/api/ai/usage` return 401
      - POSTs to all five AI routes return 401
      - favicon and `/api/version` return 200
      - booktol.com pages return 200
      - no "Bedrock refused" or startup errors in the log
   6. **Any failure rolls back automatically:** env file, unit, symlink, restart, then the gate re-checked.
   - Expect `DEPLOY OK …`. On `ROLLBACK` or `STOP`, report and stop.

## 7. After deploy
1. `HOST=... KEY_PATH=... bash ship.sh verify` → `VERIFY OK`:
   - the service is on with AI enabled
   - signed-out access is blocked: pages 303, API and AI routes 401
   - booktol.com's normal pages return 200
2. **Signed-in check (Leoncio, in his own browser; don't use his cookies or tokens):**
   - He opens https://puzzles.booktol.com/api/ai/usage while signed in as a paid member. It must show `"enabled":true` and `"creditsLeft":40` (or fewer).
   - https://puzzles.booktol.com/word-search must show the **Create with AI** card in step 1.
   - Optional: one real run, which costs 1 of his 40 credits and about a cent.
3. Report:
   - the account and role used
   - whether you created an instance profile
   - the policy name
   - model access state
   - budget name and alert thresholds (not the email)
   - the smoke lines
   - merge commit SHA
   - `DEPLOY OK` line
   - `VERIFY OK`

## Kill switch and rollback
- **Switch AI off without a deploy:** on the host,
  `sudo sed -i 's/^Environment=BEDROCK_DISABLED=0$/Environment=BEDROCK_DISABLED=1/' /etc/systemd/system/puzzles-web.service && sudo systemctl daemon-reload && sudo systemctl restart puzzles-web`.
  The "Create with AI" cards disappear. This is only with Leoncio's yes, unless members are being charged by mistake.
- **Full rollback:** `DEPLOY OK` prints the exact one-line command: restore env, unit and symlink, then restart.
- **The app fails safe on its own:** if AWS refuses a call, members see "That didn't work this time" and "This didn't use a credit."
  Create with AI pauses for 10 minutes and the cards hide.
