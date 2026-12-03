---
name: apptweak-aso
description: Research and improve an App Store or Google Play listing with AppTweak MCP keyword, competitor, review, market, and connected-console evidence. Use for app-store search, metadata, or organic acquisition questions; use OpenSEO for websites.
---

# AppTweak ASO research

Use the AppTweak MCP as the primary app-store research source. Start from the current store listing and the user's objective. Treat every metric as scoped to a store, country, language, device, and observation date. OpenSEO serves website SEO; its search volume is not app-store demand.

## Establish access and scope

1. Call `whoami`, then obtain one real `keyword_live_search` result for the target storefront before saying the MCP works. Record the account, permission scope, plan, personal-credit state, and any error. Do not spend shared credits or change a billing setting without authorization. If personal usage is exhausted, record the reset time and use clearly labeled available evidence; do not present an empty result as zero demand.
2. Read `user_workspaces`, `followed_apps_and_competitors`, `keyword_lists`, and `integrations` when relevant. Verify the app ID and market against the live store listing. A connected console account does not establish that historical data has finished syncing.
3. Choose the target store, country, language, device, app ID, release stage, and decision horizon. Use comparable competitor contexts. Record when a result came from AppTweak MCP, its UI, the public store, or the connected console.

## Audit the opportunity

1. Build a competitive set from linked apps and organic search results. Include large category leaders and closer peers where useful. Compare `app_metadata` current and history, `app_metrics` ratings and App Power, `app_category_ranking`, and `top_charts` when available. A metadata change followed by growth is correlation, not proof of its cause.
2. Expand relevant generic queries with `keyword_suggestions_top_installs`, `keyword_suggestions_top_category`, `keyword_suggestions_discover`, followed lists, and live search. Use `keyword_metrics` and `keyword_metrics_by_app` to compare demand, difficulty, relevancy, our rank, competitor rank, Chance, and Max Reach where exposed. Use `keyword_live_search` with ads excluded for dated organic results; identify top apps by Apple or Play ID and retrieve ratings separately. Label ads separately if inspected.
3. For iOS, distinguish AppTweak **Volume Estimate** from Apple's **Search Popularity**. Both use a 5–100 scale; when Apple reports 5, AppTweak can refine its estimate from other signals. Report **Max Search Popularity** and AppTweak's historical maximum volume as different fields, with their dates or lookback windows. Difficulty, Chance, Max Reach, installs, and App Power are modelled or estimated measures, not Apple acquisition totals. State unavailable fields rather than inventing them.
4. Examine `app_reviews_search`, `app_reviews_displayed`, and `app_reviews_stats` for repeated needs, praise, and complaints. Quote only short, representative excerpts with dates and app attribution. Inspect screenshots, previews, and in-app events when they help explain positioning. Do not infer event search indexing, localization coverage, or conversion effects without evidence.
5. When the integration is ready, use `app_store_connect` or the corresponding Play console tool for measured impressions, product-page views, conversion, downloads, and source or keyword breakdowns that are actually available. Record the reporting period, channel, device, and sync state. Keep these first-party outcomes separate from AppTweak market estimates and public ratings. Paid placement or spend suggests a competitor's acquisition strategy; it does not prove its conversion rate.

## Recommend and measure

1. Prioritize intent fit, observed rank gap, attainable difficulty, and value to the shipped product. Separate generic opportunities from competitor brand queries. Show the metric and date behind each material recommendation; mark missing or gated data.
2. For iOS, provide the requested number of complete title, subtitle, and keyword-field packages with exact character and UTF-8 byte counts. Check Apple's current field limits and policies. Use comma-separated keywords without spaces after commas; meaningful multiword phrases may contain spaces. Avoid repeated words across those three fields, misleading claims, and competitor names. Do not fill unused bytes with irrelevant tokens. For Google Play, check its current field rules separately.
3. Explain each material change from the live listing, including its intended query coverage and tradeoff. Propose creative, review, and localization experiments only when relevant to the market and verified product. Never assume another locale is indexed into the target storefront.
4. Establish baseline and follow-up dates for keyword rank, organic store impressions, product-page conversion, and downloads. Interpret movement against release, seasonality, and competitor changes. AppTweak ranking and reach estimates are directional; console acquisition is measured but can lag or be incomplete.

Keep research read-only unless the user specifically authorizes a listing, ads, review-response, or console change. Cite the source and observation date for substantive claims.

Sources: [AppTweak MCP](https://help.apptweak.com/en/articles/18329915-apptweak-mcp), [keyword metrics](https://help.apptweak.com/en/articles/15921268-apptweak-keyword-volume-estimate-and-search-popularity-explained), [Keyword Explorer](https://help.apptweak.com/en/articles/7896872-keyword-explorer-get-live-keyword-insights-across-stores-countries-languages), [Apple product page](https://developer.apple.com/app-store/product-page/), [Apple field reference](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information).
