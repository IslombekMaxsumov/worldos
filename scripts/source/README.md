# Raw sources (retrieved 2026-10-19)

Kept in the repo so `npm run data:extra` is reproducible offline and every value can be traced.

| File | What | Origin | Reference period |
| --- | --- | --- | --- |
| `cldr-currencyData.json` | Currency used per region, with `_from` / `_to` dates and `_tender` flag | Unicode CLDR 48 (`cldr-json` 48.2.3, `cldr-core/supplemental/currencyData.json`), https://github.com/unicode-org/cldr-json | current legal tender as of the build date |
| `pew-religious-composition-2010-2020.json` | Population by religious group (headcounts) for 201 countries/territories, 2010 and 2020 | Pew Research Center, *Religious Composition by Country, 2010-2020* (Hackett, Stonawski, Tong, Kramer, Shi & Zanetti, June 2025, doi:10.58094/5shf-2d69). Table data as embedded in https://www.pewresearch.org/religion/feature/religious-composition-by-country-2010-2020/ | 2010 and 2020 estimates |
| `pew-government-religion-2015.json` | Government's relationship with religion: official religion (43), preferred religion (40), none (106), hostile (10) | Pew Research Center, *Many Countries Favor Specific Religions, Officially or Unofficially* (3 Oct 2017), Appendix A, parsed from the PDF: https://assets.pewresearch.org/wp-content/uploads/sites/11/2017/09/29162845/Appendix-A.pdf | as of 2015 |
| `wikidata-capitals.json` | Capital cities with Uzbek, Russian and English labels | Wikidata (CC0), SPARQL: country ISO 3166-1 alpha-3 (P298) -> current capital (P36) -> labels | retrieved 2026-10-19 |

Notes
- Pew "Christians / Muslims / Unaffiliated / Buddhists / Hindus / Jews / Other religions" are the only groups in the table. "Other religions" includes folk religions, Sikhs, Baha'is, Jains, etc.
- Pew figures are *estimates of religious affiliation*, based on censuses and surveys; they do not measure practice and are rounded.
- The government-relationship classification is a 2015 snapshot. Laws change; it is shown in the app with its year.

Uzbek locale data (Unicode CLDR 48, same cldr-json 48.2.3 release, retrieved 2026-10-19)

| File | What |
| --- | --- |
| `cldr-uz-territories.json` | Country / territory names in Uzbek (`cldr-localenames-full/main/uz/territories.json`) |
| `cldr-uz-currencies.json` | Currency names in Uzbek (`cldr-numbers-full/main/uz/currencies.json`) |
| `cldr-uz-gregorian.json` | Month names and date patterns (`cldr-dates-full/main/uz/ca-gregorian.json`) |
| `cldr-uz-numbers.json` | Number symbols (decimal comma, no-break-space grouping) - applied by hand in `src/i18n/index.js` |

Why bundled: Chrome's built-in `Intl` has no Uzbek data (country and currency names come back in English, `dateStyle: "long"` prints "2026 M10 8", numbers use English separators), so Uzbek cannot be read from `Intl` there. Russian and English names still come from `Intl.DisplayNames`.
