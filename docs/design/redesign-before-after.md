# MacroMesh iOS redesign before and after

The foundation and final design tours use deterministic mock data. Each tour covers small and large iPhones in light and dark appearance, plus the small iPhone at the largest Dynamic Type size.

## What changed

| Screen | Changes |
| --- | --- |
| Today | Calories remaining, macro progress, and a dated meal timeline lead the screen. The primary Log control opens the composer and the adjacent menu holds alternate tools. Empty and error states retain the calorie target and recovery action. |
| Log | A pinned composer brings search, barcode, label scanning, and meal type into one place. Recent and reusable meals remain available above the conversation. Tool sheets share readable prompts and form styling. |
| Review and Save | Review leads with the total and shows servings, source, and assumptions per item. Save stays within reach and returns to Today with confirmation and the updated total. |
| History | A seven-day strip jumps to available dates. Day totals and shared Today meal details keep trust and nutrition coverage visible. Edit, delete, repeat, favorites, and paging retain their existing handlers. |
| Progress | A range picker and Swift Charts show trusted weigh-ins. The weekly comparison plots the seven-day calorie average and marks the saved daily calorie goal. Text reports both values. |
| Profile | An inset-grouped list organizes goals, body, food tools, reminders, account, and privacy. Guests and signed-in users can open the protected account export through the iOS share sheet. |
| First-run setup | Welcome shows the MacroMesh mark and a four-step indicator tracks progress. Profile fields, validation, optional reminders, and skip behavior carry through the existing flow. |

## Screenshot pairs

Each PNG uses mock data and is under 400 KB. The original attachments preserve full simulator resolution.

| Screen | Before | After |
| --- | --- | --- |
| Today · small, light | <img src="screenshots/today-small-light-before.png" alt="Today · small, light, before" width="220"> | <img src="screenshots/today-small-light-after.png" alt="Today · small, light, after" width="220"> |
| Log · small, dark | <img src="screenshots/log-small-dark-before.png" alt="Log · small, dark, before" width="220"> | <img src="screenshots/log-small-dark-after.png" alt="Log · small, dark, after" width="220"> |
| Food Search · large, light | <img src="screenshots/search-large-light-before.png" alt="Food Search · large, light, before" width="220"> | <img src="screenshots/search-large-light-after.png" alt="Food Search · large, light, after" width="220"> |
| Meal review · small, light | <img src="screenshots/review-small-light-before.png" alt="Meal review · small, light, before" width="220"> | <img src="screenshots/review-small-light-after.png" alt="Meal review · small, light, after" width="220"> |
| Save confirmation · small, dark | <img src="screenshots/save-small-dark-before.png" alt="Save confirmation · small, dark, before" width="220"> | <img src="screenshots/save-small-dark-after.png" alt="Save confirmation · small, dark, after" width="220"> |
| History · large, light | <img src="screenshots/history-large-light-before.png" alt="History · large, light, before" width="220"> | <img src="screenshots/history-large-light-after.png" alt="History · large, light, after" width="220"> |
| Progress · large, dark | <img src="screenshots/progress-large-dark-before.png" alt="Progress · large, dark, before" width="220"> | <img src="screenshots/progress-large-dark-after.png" alt="Progress · large, dark, after" width="220"> |
| Profile · small, light | <img src="screenshots/profile-small-light-before.png" alt="Profile · small, light, before" width="220"> | <img src="screenshots/profile-small-light-after.png" alt="Profile · small, light, after" width="220"> |
| First-run setup · large, light | <img src="screenshots/setup-large-light-before.png" alt="First-run setup · large, light, before" width="220"> | <img src="screenshots/setup-large-light-after.png" alt="First-run setup · large, light, after" width="220"> |
| First-run setup · small, largest text | <img src="screenshots/setup-small-accessibility-before.png" alt="First-run setup · small, largest text, before" width="220"> | <img src="screenshots/setup-small-accessibility-after.png" alt="First-run setup · small, largest text, after" width="220"> |

## Simulator attachments

Each configuration has its own design tour artifact. The table lists the exact attachment names in the exported XCTest manifests.

- Before · Foundation commit `315c563`. [Simulator run](https://github.com/TyCodes101/calorie-compass/actions/runs/47251799119)
- After · Redesign commit `7a9e2fb`. [Simulator run](https://github.com/TyCodes101/calorie-compass/actions/runs/47417553604)

| Screen | Simulator | Before attachment | After attachment |
| --- | --- | --- | --- |
| Today | small-light-default | `01-today-filled_0_0E9CD61A-C369-41EE-9180-E07FD264F7D5.png` | `01-today-filled_0_8F5105A1-E2FC-4C62-99A5-C0D07493E534.png` |
| Today | small-dark-default | `01-today-filled_0_34C61277-E96E-4A85-AF36-51BB94142828.png` | `01-today-filled_0_0DA884D5-625F-41A3-B2B0-BFF0BF26B234.png` |
| Today | large-light-default | `01-today-filled_0_3F421078-305B-4652-98CB-E07B9A1F311E.png` | `01-today-filled_0_6E62D841-92B6-44C6-AA65-C520EF437BD3.png` |
| Today | large-dark-default | `01-today-filled_0_CCE9823B-C440-446D-B836-81BAAE95CBAF.png` | `01-today-filled_0_0B91C5A5-ED0B-499A-9DF2-9D68A3AC791A.png` |
| Today | small-light-accessibility | `01-today-filled_0_482C2B2D-60A9-41FE-B8C6-AD83C0B308FD.png` | `01-today-filled_0_8E1C76E3-C758-4BAB-8CBF-DEE6D9DABD1E.png` |
| Today empty | small-light-default | `02-today-empty_0_C79C8C32-3689-4108-A496-57118BD7B6B0.png` | `02-today-empty_0_32D3BC45-C7F5-47A1-94C8-FC937B7F7135.png` |
| Today empty | small-dark-default | `02-today-empty_0_908CB00E-4436-4C08-8567-1DDFC4C62533.png` | `02-today-empty_0_EB719CC8-AB89-4D0F-8CC6-2602733B69FD.png` |
| Today empty | large-light-default | `02-today-empty_0_F592F4F6-F175-4AD6-A8D4-4777A8F213FB.png` | `02-today-empty_0_9236A9B5-F7DB-4C00-B866-E66C086EE191.png` |
| Today empty | large-dark-default | `02-today-empty_0_2F17A9EC-7313-461F-9403-4B661202632D.png` | `02-today-empty_0_6E083AF2-7016-4E50-9DE8-03E6DE439471.png` |
| Today empty | small-light-accessibility | `02-today-empty_0_C76FD9E6-0BCD-4AEE-98AC-9A4443F94E44.png` | `02-today-empty_0_132D7F31-987B-47CF-853E-B2A70F8D756D.png` |
| Log | small-light-default | `03-log-idle_0_2F36CF62-DBAB-42DE-B78B-8F13D138CC61.png` | `03-log-idle_0_5AEBE984-1B8F-43F8-A841-62D1D20CB5BB.png` |
| Log | small-dark-default | `03-log-idle_0_4BA1AA98-8630-4C7D-8946-0A65E82ED123.png` | `03-log-idle_0_0AC0F820-071C-46D2-8467-E8B20EBECA6D.png` |
| Log | large-light-default | `03-log-idle_0_B6C2153D-98CF-4D32-9417-DAC9ABCBCC8B.png` | `03-log-idle_0_2674B860-9E5A-4882-8771-6864A95852A8.png` |
| Log | large-dark-default | `03-log-idle_0_406CA6C0-0FDA-49FB-82E2-6559791C8E10.png` | `03-log-idle_0_EA495CF4-AC8B-4907-8BED-38F83A6DE4FA.png` |
| Log | small-light-accessibility | `03-log-idle_0_AA98FE49-4744-4696-B7B8-D25E4861E288.png` | `03-log-idle_0_F64F7293-9FDF-4D3B-9E4D-F87CCB51D9A0.png` |
| Food Search | small-light-default | `04-log-search_0_8157FE2B-BD19-45F5-A28C-3BB1FFB034E9.png` | `04-log-search_0_2C8B409D-7BBC-463A-BE8E-93C75F5B2203.png` |
| Food Search | small-dark-default | `04-log-search_0_B12AE7C5-7FC4-404E-9273-0102845185BE.png` | `04-log-search_0_EDE5F2A8-E5BF-4AF7-924F-B52C063C5776.png` |
| Food Search | large-light-default | `04-log-search_0_6E62117B-6487-434B-9331-A9031DFB536A.png` | `04-log-search_0_103932D8-B1FB-4E54-95FD-43CDFCF24678.png` |
| Food Search | large-dark-default | `04-log-search_0_136858DA-FE6F-4943-B7C6-FD96015F3201.png` | `04-log-search_0_BAD23B53-FABC-4CCD-A6A1-F4646B32A9DD.png` |
| Food Search | small-light-accessibility | `04-log-search_0_BB03F917-C07F-4BB1-A747-F324107D79DA.png` | `04-log-search_0_1D38E08E-3D92-43A0-A12A-7F044A46187B.png` |
| Meal review | small-light-default | `05-review-mixed-sources_0_C7850541-9178-425C-A8F5-984787F839D2.png` | `05-review-mixed-sources_0_447AC5FA-72A2-45D7-94DD-9AF1536C6DDD.png` |
| Meal review | small-dark-default | `05-review-mixed-sources_0_839EFE9D-C7E6-4A18-AD66-1D784D4C76AF.png` | `05-review-mixed-sources_0_FEB41298-8D24-459B-8873-FE2A99C04F46.png` |
| Meal review | large-light-default | `05-review-mixed-sources_0_DA65907E-4E6B-447F-A1A4-4E0800A9F2C3.png` | `05-review-mixed-sources_0_5F93829E-D6DB-4E7B-97F5-F026EF85ECF6.png` |
| Meal review | large-dark-default | `05-review-mixed-sources_0_53630AC4-665F-49DE-99E3-D3F53814C075.png` | `05-review-mixed-sources_0_196CF303-E619-4850-9FE5-07A0AA2BF5D2.png` |
| Meal review | small-light-accessibility | `05-review-mixed-sources_0_25CDE44E-5167-46B7-A4CB-A0133ABC40F4.png` | `05-review-mixed-sources_0_C60AEE62-D352-47EC-95B8-F608EF1B6895.png` |
| Save confirmation | small-light-default | `06-save-confirmation_0_77EBCD17-8986-474D-81B6-945B33E9B648.png` | `06-save-confirmation_0_38C6A03A-E29B-4F33-8844-D55099F1CCD8.png` |
| Save confirmation | small-dark-default | `06-save-confirmation_0_19F73AA7-62A7-4C2B-9795-838DEE3260B1.png` | `06-save-confirmation_0_0BDB54E6-54D0-45B1-B2B7-7FCF656C39FB.png` |
| Save confirmation | large-light-default | `06-save-confirmation_0_5CEEF90E-E823-41A2-B8FB-A290F986528B.png` | `06-save-confirmation_0_302E6797-2833-4897-9414-345A132D4880.png` |
| Save confirmation | large-dark-default | `06-save-confirmation_0_65A50CD7-42D1-4D26-A57A-3EB07E05FF25.png` | `06-save-confirmation_0_3ED53611-7E8B-4441-A1F3-657A23493978.png` |
| Save confirmation | small-light-accessibility | `06-save-confirmation_0_DFD6EE73-EE6C-448C-BE4A-F70CE5E08421.png` | `06-save-confirmation_0_0D2B623F-A070-4AC0-A64D-4A519C29F1B1.png` |
| History | small-light-default | `07-history_0_25E516AD-6DB1-435F-B69A-0D77B2BE846A.png` | `07-history_0_4F1DF0F9-6BB7-4576-B336-D9221B0A67BB.png` |
| History | small-dark-default | `07-history_0_3FE5A0FD-324F-4F01-8C52-1473088426C6.png` | `07-history_0_D9F083E0-77B5-427D-B2C9-621BEAE7F079.png` |
| History | large-light-default | `07-history_0_70A708EA-8D7A-4149-A1BD-7CD753C5415F.png` | `07-history_0_420F0797-2DF9-4F25-AAB8-3A90E0443DC3.png` |
| History | large-dark-default | `07-history_0_8F266334-FD9B-4EE1-9859-F73B19CA8C0E.png` | `07-history_0_2C9D691D-0192-4285-B6F7-90C324A8BF66.png` |
| History | small-light-accessibility | `07-history_0_DD9487FE-0931-4EE2-96E6-1F973C032B74.png` | `07-history_0_CF11C085-01E4-405F-8BA2-EBE407741D70.png` |
| Progress | small-light-default | `08-progress_0_F6C469F0-4EE3-4807-838C-25AE626BF89C.png` | `08-progress_0_672EFC5F-2DF7-4077-85EC-40BF172166C8.png` |
| Progress | small-dark-default | `08-progress_0_7FD0CD4C-2B7A-446D-A0E5-8131FE78C842.png` | `08-progress_0_ADB0EAAF-B445-452D-B1EE-D95D56BDA326.png` |
| Progress | large-light-default | `08-progress_0_3FDF3734-683C-459B-A0F4-6ECB508DFD2E.png` | `08-progress_0_7CA3AC05-4CDC-40FB-981B-5B459042A88A.png` |
| Progress | large-dark-default | `08-progress_0_8A775EDB-C038-411C-A36B-512EDB44D3DE.png` | `08-progress_0_F93FB138-CF6C-48C1-A865-313636C11B99.png` |
| Progress | small-light-accessibility | `08-progress_0_0019BA26-8D92-4F95-A40D-9F4E6507D531.png` | `08-progress_0_CC120F90-9FCE-429E-9073-F3F800675CD6.png` |
| Profile | small-light-default | `09-profile_0_B09E57BD-408C-4466-BEE0-E38ECD16AC00.png` | `09-profile_0_B1311C8E-BF0B-4C66-BCD8-D4A8E965E83C.png` |
| Profile | small-dark-default | `09-profile_0_D0AB1504-F3F8-4F8E-A608-443600A4828B.png` | `09-profile_0_40DE541F-DFEB-4A1D-8761-C4D379FB13D9.png` |
| Profile | large-light-default | `09-profile_0_4E0D849C-5025-41F0-82ED-EFA07ADC8042.png` | `09-profile_0_0F14F9B1-3344-4E57-BAB2-76B22F634088.png` |
| Profile | large-dark-default | `09-profile_0_3861BDCF-ECA3-43DB-8A59-456B274DE70D.png` | `09-profile_0_4210C45A-ABB4-40E1-8FA5-1DA6E9C4BC02.png` |
| Profile | small-light-accessibility | `09-profile_0_43D22F02-F27B-40A0-98A5-3ACF8BAC1F09.png` | `09-profile_0_726A3C6C-DF73-4852-BD5B-47C08C46F9F3.png` |
| First-run setup | small-light-default | `10-first-run_0_950A51F8-80C6-4718-8DF2-A4FB9C44AA7A.png` | `10-first-run_0_716D4AD9-BC4D-4FBB-9C76-D7C5CF32C579.png` |
| First-run setup | small-dark-default | `10-first-run_0_6EDD686F-8FEB-46D3-84DB-BB46DEB719AD.png` | `10-first-run_0_DB2E039C-3D9A-4103-ABAC-729A0BBCB3B9.png` |
| First-run setup | large-light-default | `10-first-run_0_22746A37-A55A-431D-AF88-CC8604E3D628.png` | `10-first-run_0_AE5C16DE-5EA7-40A7-867F-98F3C943CD7F.png` |
| First-run setup | large-dark-default | `10-first-run_0_313E56E6-ABCC-4DCE-A7D6-205D83BB86DD.png` | `10-first-run_0_5CE432C2-F2F0-476A-8148-9EACBEAD77A2.png` |
| First-run setup | small-light-accessibility | `10-first-run_0_C4905DF1-4ABD-44E6-8FE5-0D5583A875C8.png` | `10-first-run_0_1580EDE8-D58F-415B-BCE0-DA55145D0991.png` |
| Today error | small-light-default | `11-today-error_0_F4283858-7914-4F22-A2BB-0E8AA19C8079.png` | `11-today-error_0_7F5F49DC-F370-4C44-83BB-84469477BDD0.png` |
| Today error | small-dark-default | `11-today-error_0_A8F87266-14CC-4815-8D92-7BAB38D2E5F1.png` | `11-today-error_0_E6814262-23F3-4A44-A396-D01DB3A5AE41.png` |
| Today error | large-light-default | `11-today-error_0_82595100-EFCE-440B-90F8-8A8DC78152E7.png` | `11-today-error_0_AF3B0309-B83D-4F3F-9142-357561AD809F.png` |
| Today error | large-dark-default | `11-today-error_0_E16F2C78-E65C-4C2A-B6C1-2D1E94929D03.png` | `11-today-error_0_79A11DEE-0149-4419-BB04-5B0FD40F630A.png` |
| Today error | small-light-accessibility | `11-today-error_0_9AEBD0B8-F189-446A-B8F1-5B47341944BD.png` | `11-today-error_0_49347F1D-2E2E-4D82-8CFE-8219BC27FBE6.png` |
| Guest account export | small-light-default | — | `12-account-export-share_0_D8D9C09B-69F7-4778-B135-F942C6A56466.png` |
| Guest account export | small-dark-default | — | `12-account-export-share_0_2A567BB2-FD0E-40A6-8153-68FB39BAFD66.png` |
| Guest account export | large-light-default | — | `12-account-export-share_0_3E7CD5C7-FAAE-40E4-9108-43EDD1A81CFA.png` |
| Guest account export | large-dark-default | — | `12-account-export-share_0_2D150C54-768E-4435-8121-51ED4BEBEA87.png` |
| Guest account export | small-light-accessibility | — | `12-account-export-share_0_58F81F13-CCA9-4E51-ABDD-5E791FD083F3.png` |
| Barcode scanner | small-light-default | — | `13-log-barcode_0_B0DBED9D-937E-4E52-955D-EACAA20AE637.png` |
| Barcode scanner | small-dark-default | — | `13-log-barcode_0_DD76CD43-A444-4E9B-AB64-D5AB6E19D6C8.png` |
| Barcode scanner | large-light-default | — | `13-log-barcode_0_E2AE9196-C953-4952-BB5D-94B540D6D63F.png` |
| Barcode scanner | large-dark-default | — | `13-log-barcode_0_7E4520D7-E775-4F0B-A650-80F4DC99D7A4.png` |
| Barcode scanner | small-light-accessibility | — | `13-log-barcode_0_E0DCF706-AAF0-4F04-85C9-F9A4258A3085.png` |
| Nutrition label | small-light-default | — | `14-log-nutrition-label_0_CB599394-31F6-4002-9133-627DCBF464C3.png` |
| Nutrition label | small-dark-default | — | `14-log-nutrition-label_0_E7DD8E46-6734-4F72-B984-EBAE8419DAC3.png` |
| Nutrition label | large-light-default | — | `14-log-nutrition-label_0_6918D192-5D54-4205-8588-4EAA4246C565.png` |
| Nutrition label | large-dark-default | — | `14-log-nutrition-label_0_48C36C62-7F1E-4443-88EA-97C6527A4B62.png` |
| Nutrition label | small-light-accessibility | — | `14-log-nutrition-label_0_0242B4B1-2AC1-40FB-A06B-C97D46421D61.png` |
| Manual barcode | small-light-default | — | `15-log-enter-barcode_0_E624F5FF-0028-4D3F-AC7B-FDF8FF82014C.png` |
| Manual barcode | small-dark-default | — | `15-log-enter-barcode_0_388DA8A6-98CF-415D-A82F-AF94DB70BA31.png` |
| Manual barcode | large-light-default | — | `15-log-enter-barcode_0_81B9639F-99DE-4C32-90A9-9278DD784D17.png` |
| Manual barcode | large-dark-default | — | `15-log-enter-barcode_0_99062285-A407-4052-BCB7-3C7F7699A658.png` |
| Manual barcode | small-light-accessibility | — | `15-log-enter-barcode_0_C6268D73-591F-41F9-8F9C-0D458AA4EA88.png` |
| Quick Add | small-light-default | — | `16-log-quick-add_0_28ACDC29-A54F-4B14-84F4-1BA530FEE0BE.png` |
| Quick Add | small-dark-default | — | `16-log-quick-add_0_94058086-F512-4B38-A5F9-A1D290921086.png` |
| Quick Add | large-light-default | — | `16-log-quick-add_0_64E9668A-DB7E-4FB6-B633-BB2BC8781CD5.png` |
| Quick Add | large-dark-default | — | `16-log-quick-add_0_C7DDDD8D-3432-4A29-BDF9-96456853EEEC.png` |
| Quick Add | small-light-accessibility | — | `16-log-quick-add_0_03CF58DF-CFCD-43ED-98A6-B643B36AA208.png` |
| Custom Food | small-light-default | — | `17-log-custom-food_0_C2D88FA7-5A6B-4A0A-935F-53C99D65A211.png` |
| Custom Food | small-dark-default | — | `17-log-custom-food_0_C19BAE60-0DEA-4980-AFA0-A88A6C2062B9.png` |
| Custom Food | large-light-default | — | `17-log-custom-food_0_811F2A95-980A-4DFC-898B-DB9DD92B5B2D.png` |
| Custom Food | large-dark-default | — | `17-log-custom-food_0_851573A6-8EEA-47B0-B27A-464110386D20.png` |
| Custom Food | small-light-accessibility | — | `17-log-custom-food_0_41AF4193-338B-4327-A5AA-8A12CFCF78DF.png` |
| Progress calorie goal | small-light-default | — | `18-progress-calorie-goal_0_177DF36E-0217-487B-9E5D-7095396FA89F.png` |
| Progress calorie goal | small-dark-default | — | `18-progress-calorie-goal_0_83B8C0B2-0B4C-4561-A357-80186B1DC159.png` |
| Progress calorie goal | large-light-default | — | `18-progress-calorie-goal_0_698A18D7-F8FD-4E5C-9ACD-FCE7D0F419DF.png` |
| Progress calorie goal | large-dark-default | — | `18-progress-calorie-goal_0_74AA79FA-FD1C-46A2-9676-6959C602313B.png` |
| Progress calorie goal | small-light-accessibility | — | `18-progress-calorie-goal_0_3793EA42-9370-4D0C-A8DC-C2B9972E806E.png` |

### First-week onboarding and Profile sheets

The same iOS run also includes the `first-week-screenshots` artifact from the native first-week tests.

| Device | Attachment |
| --- | --- |
| iPhone 17 | `Privacy · largest text_0_2EC00FB6-54A7-4563-93C8-44DA865B5CA1.png` |
| iPhone 17 | `Profile reminders · largest text_0_04C94403-186C-4750-BFF6-693B97A34B0F.png` |
| iPhone 17 | `Reminders in setup · largest text_0_7D421FBE-7524-4BDC-90A9-E051B0128D38.png` |
| iPhone 17 | `Goal · largest text_0_C904468F-5D06-4407-BDF8-687C840BB6EB.png` |
| iPhone 17 | `About you · largest text_0_CD8A9C7A-D90A-45BD-9BE3-C533BFDBA1F2.png` |
| iPhone 17 | `Welcome · largest text_0_3CCCCAA5-13ED-4F28-A804-C42DC26DEC54.png` |
| iPhone 17 | `Privacy_0_FE58DCA8-561D-440B-80FA-8403420B3020.png` |
| iPhone 17 | `Profile reminders_0_FB3D878A-D5D2-49A6-8607-2922E6832139.png` |
| iPhone 17 | `Reminders in setup_0_4040F86C-5679-410E-ACD2-0972F90703DC.png` |
| iPhone 17 | `Goal_0_738353D6-2DC0-467C-858E-C65C3AFB3570.png` |
| iPhone 17 | `About you_0_B6DDD961-9B66-43D4-80C4-6158538807FD.png` |
| iPhone 17 | `Welcome_0_EAC02BE6-3F1E-4587-8F27-1632C168F89C.png` |

## Native review

**Axiom Liquid Glass review.** The iOS 26 and later tab bar uses system chrome. Today groups its interactive tool and Log controls in one GlassEffectContainer. Log uses a single regular-glass composer surface with an opaque fallback for largest text or Reduce Transparency. The iOS 17–25 source paths use UIKit tab appearance and SwiftUI materials. Meal, progress, and settings content stays on solid surfaces. The review rated adoption partial because native search remains within the relevant flows and the pinned composer and onboarding footer retain their tested layout. The project has no compatibility opt-out.

**Axiom accessibility review.** The five simulator tours exercise small and large iPhones in light and dark, plus largest Dynamic Type on the small phone. The largest-text tour verifies the pinned review and composer, readable chart dates, the scrollable setup intro and protected guest export to the Save to Files action. The first-week suite also exercises the form, optional reminders, skip and return, and the first meal. History has labeled date and meal actions. Progress exposes the weigh-in date and weight for individual chart points and reads the week average and daily goal as text.

The selected Today tab label measured approximately 9.60–9.86:1 in the final standard light captures and 9.25:1 in dark, using representative rendered text and adjacent fill pixels. The earlier light captures measured 3.78–3.88:1. History's empty dates now use readable static labels. The Profile action rows leave extra width for labels at accessibility sizes. Setup prompts use the readable secondary color, and the pinned buttons have their own layout space.

Physical-device checks include VoiceOver through Today → Log → Review → Save and saving the export to Files as a guest and signed in. Apple's system share sheet and optional Apple Health authorization also require device verification.
