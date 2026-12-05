# Create with AI: AWS steps for Leoncio to approve

Status: **approved by Leoncio on Dec 5, 2026 (12:56 PM ET)**; Codex runs them from his Mac following
`docs/ai-books-golive-codex.md`. This page lists the exact AWS changes the Create-with-AI backend needs.
While `BEDROCK_DISABLED=1`, every AI route answers "Create with AI isn't turned on yet" and never calls AWS.
Agents never run these steps on their own and never put AWS keys in the repo or in chat.

Approved plan (Dec 5, 2026): Claude Haiku 5.5 for text, Claude Sonnet 5.5 for crossword clue checks
(and journals later), Stability AI on Bedrock for pictures, a $4 hard AI cost cap per member per month,
40 credits per member per month, and a $150/month AWS Budget alert.

| What | Model / profile id | Region | Source |
| --- | --- | --- | --- |
| Text | `global.anthropic.claude-haiku-5-5` | called from us-east-1 | Bedrock model card for Claude Haiku 5.5 |
| Checks | `global.anthropic.claude-sonnet-5-5` | called from us-east-1 | Bedrock pricing page (Global CRIS row) |
| Mystery maker (unchanged) | `us.anthropic.claude-sonnet-5-5` (`BEDROCK_MODEL_ID`) | us-east-1 | docs/ai-cases.md |
| Coloring pages | `stability.stable-image-core-v1:1` | **us-west-2 only** | Bedrock "Supported foundation models" |
| Covers | `stability.sd3-5-large-v1:0` | **us-west-2 only** | same |
| Premium covers | `stability.stable-image-ultra-v1:1` | **us-west-2 only** | same |

`<ACCOUNT_ID>` below is Booktol's AWS account id. Codex fills it in at approval time; it is not in this repo.

## 1. Read-only checklist for Codex (no changes)

Run on the Mac or the host with read-only commands, report the results to Leoncio, change nothing:

1. Which identity the host uses today: `aws sts get-caller-identity` on the host (as `ubuntu`). Expect either an
   instance profile role or "Unable to locate credentials". Report the role **name** only.
2. Is an instance profile attached to the puzzles EC2 instance?
   `aws ec2 describe-instances --instance-ids <id> --query 'Reservations[].Instances[].IamInstanceProfile'`.
3. If a role exists, list what it may already do: `aws iam list-attached-role-policies --role-name <role>` and
   `aws iam list-role-policies --role-name <role>`. Note anything broader than this page asks for.
4. Model access (read-only): `aws bedrock list-inference-profiles --region us-east-1 --query "inferenceProfileSummaries[?contains(inferenceProfileId, 'claude-haiku-5-5') || contains(inferenceProfileId, 'claude-sonnet-5-5')].[inferenceProfileId,status]"`
   and `aws bedrock list-foundation-models --region us-west-2 --by-provider stability --query 'modelSummaries[].modelId'`.
5. Existing budgets: `aws budgets describe-budgets --account-id <ACCOUNT_ID> --query 'Budgets[].BudgetName'`.
6. The server env file has no AWS keys: `grep -c '^AWS_ACCESS_KEY_ID=' /var/www/puzzles-web/shared/.env` → expect `0`.
7. The meter's folder is writable by the service user: `sudo -u ubuntu test -w /var/www/puzzles-web/shared && echo ok`.

## 2. Model access (needs Leoncio's yes)

1. Bedrock console → **us-east-1** → Model catalog → **Claude Haiku 5.5** and **Claude Sonnet 5.5**: complete
   Anthropic's one-time use-case form if asked. Bedrock subscribes the account on the first call; do that first call
   as an admin in *Playground → Chat* (one short prompt each, a fraction of a cent).
2. Bedrock console → **us-west-2** → Model catalog → **Stable Image Core**, **Stable Diffusion 3.5 Large**
   (and **Stable Image Ultra** only if premium covers are wanted): accept the Stability terms; first call from the
   Image playground as an admin. Pictures stay off in the app until step 5.

## 3. Instance role limited to `bedrock:InvokeModel` (needs Leoncio's yes)

Use an **EC2 instance role**, not an IAM user with keys: nothing to store or rotate, and nothing for the env file.
If the instance already has a role, add this as an inline policy on it; otherwise create role `puzzles-web-bedrock`
(trusted entity: EC2), attach the policy, and attach the role's instance profile to the instance.

With a role there are no keys in the environment, so the app can't tell credentials exist: the unit sets
`BEDROCK_USE_INSTANCE_ROLE=1` next to `BEDROCK_DISABLED=0` (and points `AWS_CONFIG_FILE` /
`AWS_SHARED_CREDENTIALS_FILE` at `/dev/null`, so only the role is used). It does nothing while `BEDROCK_DISABLED=1`.

**For this launch (text only) leave out the `StabilityImagesUsWest2` statement**: pictures stay off
(`AI_IMAGES_ENABLED=0`). Add it in a later, separate approval.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ClaudeGlobalProfiles",
      "Effect": "Allow",
      "Action": "bedrock:InvokeModel",
      "Resource": [
        "arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/global.anthropic.claude-haiku-5-5",
        "arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/global.anthropic.claude-sonnet-5-5"
      ]
    },
    {
      "Sid": "ClaudeModelsBehindTheGlobalProfiles",
      "Effect": "Allow",
      "Action": "bedrock:InvokeModel",
      "Resource": [
        "arn:aws:bedrock:*::foundation-model/anthropic.claude-haiku-5-5",
        "arn:aws:bedrock:*::foundation-model/anthropic.claude-sonnet-5-5",
        "arn:aws:bedrock:::foundation-model/anthropic.claude-haiku-5-5",
        "arn:aws:bedrock:::foundation-model/anthropic.claude-sonnet-5-5"
      ],
      "Condition": { "StringLike": { "bedrock:InferenceProfileArn": "arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/global.anthropic.claude-*-5-5" } }
    },
    {
      "Sid": "StabilityImagesUsWest2",
      "Effect": "Allow",
      "Action": "bedrock:InvokeModel",
      "Resource": [
        "arn:aws:bedrock:us-west-2::foundation-model/stability.stable-image-core-v1:1",
        "arn:aws:bedrock:us-west-2::foundation-model/stability.sd3-5-large-v1:0"
      ]
    }
  ]
}
```

Notes:
- Only `bedrock:InvokeModel` (Converse uses it). No streaming, no `bedrock:*`, no Marketplace permissions.
- Global cross-Region profiles route to any commercial Region, so the model ARNs use `*` and the Region-less
  form; the condition keeps those reachable only through the two profiles. Codex should confirm the exact
  form against AWS's "Global cross-Region inference" IAM page when applying, and test with `aws bedrock-runtime converse`.
- The mystery maker still calls `us.anthropic.claude-sonnet-5-5` (`BEDROCK_MODEL_ID`). If it should be on too,
  add `arn:aws:bedrock:us-east-1:<ACCOUNT_ID>:inference-profile/us.anthropic.claude-sonnet-5-5` and the
  us-east-1/us-east-2/us-west-2 `anthropic.claude-sonnet-5-5` model ARNs (see docs/ai-cases.md), or point
  `BEDROCK_MODEL_ID` at the global profile instead.
- Add `stability.stable-image-ultra-v1:1` only if premium covers are approved.

## 4. $150/month AWS Budget alarm (needs Leoncio's yes)

Billing console → Budgets → Create budget → Cost budget, monthly, **$150**, scope: *Service = Amazon Bedrock*
(or the whole account if preferred). Alerts to Leoncio's email at **50% / 80% / 100% actual** and **100% forecasted**.
CLI equivalent (Codex, after approval):

```bash
aws budgets create-budget --account-id <ACCOUNT_ID> \
  --budget '{"BudgetName":"booktol-bedrock-monthly","BudgetLimit":{"Amount":"150","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST","CostFilters":{"Service":["Amazon Bedrock"]}}' \
  --notifications-with-subscribers \
  '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":50,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<LEONCIO_EMAIL>"}]},
    {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<LEONCIO_EMAIL>"}]},
    {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<LEONCIO_EMAIL>"}]},
    {"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<LEONCIO_EMAIL>"}]}]'
```

The budget only alerts. The hard stop is in the app: the $4 per-member cap, the daily caps, and
`BEDROCK_DISABLED=1` (restart `puzzles-web`) as the kill switch. An automatic budget action that detaches the
Bedrock policy at 100% is possible later; it would be a separate approval.

## 5. Turning it on (needs Leoncio's yes, after steps 2–4 and a merged, deployed release)

The settings live in `deploy/puzzles/puzzles-web.service` (reviewed in the PR), not in the env file:

```
Environment=BEDROCK_DISABLED=0
Environment=BEDROCK_USE_INSTANCE_ROLE=1
Environment=AWS_SHARED_CREDENTIALS_FILE=/dev/null
Environment=AWS_CONFIG_FILE=/dev/null
Environment=AWS_REGION=us-east-1
Environment=AI_TEXT_REGION=us-east-1
Environment=AI_IMAGE_REGION=us-west-2
Environment=AI_IMAGES_ENABLED=0
Environment=AI_USAGE_DIR=/var/www/puzzles-web/shared/ai-usage
```

systemd lets `EnvironmentFile=` **override** `Environment=` lines, so `/var/www/puzzles-web/shared/.env` must not
set any of these names. The go-live package removes the old `BEDROCK_DISABLED=1` line from it (backup kept,
restored on rollback), and `deploy.sh` refuses an env file that sets them.

**Kill switch:** set `Environment=BEDROCK_DISABLED=1` in `/etc/systemd/system/puzzles-web.service`, then
`sudo systemctl daemon-reload && sudo systemctl restart puzzles-web`. The "Create with AI" cards disappear.
If AWS refuses a Bedrock call (access, policy, model or region), the app also pauses Create with AI by itself
for `AI_BLOCK_MINUTES` (10): members see the calm error, no credit is charged, and the cards hide.

## 6. After turning on: what to watch

- `journalctl -u puzzles-web | grep ai-books` shows every call's tokens, estimated cost and the hold.
- `/var/www/puzzles-web/shared/ai-usage/usage-YYYY-MM.jsonl` is the per-member ledger (hashed member ids).
- AWS Cost Explorer, service *Amazon Bedrock*, daily, against the $150 budget.
