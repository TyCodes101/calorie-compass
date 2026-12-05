# Food reliability preview verification

The first #96 preview used the isolated database before its smoke test. [Isolation probe](https://github.com/TyCodes101/calorie-compass/actions/runs/47577814341/job/145855090449)

The adversarial run uses the same provider behavior as the app, with an additional preview-only safeguard for uncached USDA calls. Across preview instances, requests reserve a database slot at least 12.2 seconds apart, and each deployment can reserve at most 390 calls. If a slot remains unavailable after one interval, that lookup falls through without using the shared key. Production and cache hits use their existing paths. The run must still meet the accuracy bars.
