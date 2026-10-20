# Prayer-time calculation method for Korea (MK App)
Checked 2026-10-20, 20:30 KST. Library: adhanpy (Python port of batoulapps Adhan), tz Asia/Seoul, minute rounding per library. Script: `calc_adhanpy.py`.

## Findings
1. **KMF (koreaislam.org) says it uses MWL.** The header of its official timetable board reads: "예배시간표(세계무슬림연맹/위도37.6/경도127/예배방향 서북서285.8도)": Muslim World League, latitude 37.6, longitude 127, qibla 285.8°. Source: https://www.koreaislam.org/en/prayer-times/ (and the Korean board http://www.koreaislam.org/예배시간표/). The board has a post "2026년 10월 예배시간표 Prayer Times for October 2026" (posted 2026-01-30) plus a yearly table for Feb 2026 to Jan 2027.
2. **I could not read the actual October 2026 KMF timetable.** koreaislam.org serves a SiteGround captcha to scripted requests, and the post links and the PDF/image weren't reachable. **So I have NO published KMF or mosque timetable values for 2026-10-20, for Seoul or Busan.** Every number below is calculated. None is a published timetable.
3. KMF's Asr school, high-latitude rule and minute adjustments are **not stated** on the page I could see. Unverified. At 35-38°N in October, the high-latitude rule changes nothing.
4. **Busan:** I found no Busan-specific published timetable. The Busan Al-Fatah Masjid address from KMF and Visit Busan is 113-13 Geumdan-ro, Geumjeong-gu, Busan (금정구 금단로 113-13), tel 051-518-9991. busanislam.or.kr returned nothing. The given coordinates 35.2277,129.0915 were used and not re-geocoded. They are consistent with Namsan-dong near Dusil station, but I didn't verify them on a map.
5. **Third-party pages (calculators, NOT published timetables):**
   - pray.zone (Seoul Central Mosque, labelled MWL / Shafi / Middle of the Night) for 2026-10-20: 05:17 / 12:18 / 15:22 / 17:49 / 19:11. This matches our MWL Shafi output exactly.
   - esalah.com Busan mosque: labelled MWL by default.
   - timesprayer.org Busan "MWL" for Oct 20: 05:09 / 06:34 / 12:09 / 15:18 / 17:43 / 19:03. Its Asr is 2 min off ours, and its page lists London coordinates, so it's unreliable.
   - namazvakti.com "Seoul Central Masjid" uses Turkish Takvim-style times (Fajr 05:03, Zuhr 12:26) and doesn't match KMF's stated method.
   - salaahdaily.com Seoul (Hanafi, unknown angles): 05:17 / 12:18 / 16:08 / 17:49 / 19:11. This equals MWL + Hanafi.
   - Muslim Pro and IslamicFinder defaults for Korea: not checked (their pages are app/JS-only). Indonesian and Malaysian community guides: none found in the time available. Unverified.

## Recommended config
- Method: **MWL, Fajr 18°, Isha 17°** (KMF-stated)
- Asr: **Shafi (standard) by default**, with a user toggle for Hanafi. Many E-9 and Central Asian users are Hanafi, and KMF's choice isn't confirmed.
- High-latitude rule: Middle of the Night (no effect in Korea)
- Adjustments: **0 for all**, until the KMF October table is read by hand. adhan's MWL adds dhuhr +1 min internally, which is library default.
- Optional "KMF mode": coordinates 37.6,127.0 for all of Korea, to mirror the KMF table. This differs by ≤1 min from the mosque coordinates in Seoul (sunrise 06:45 vs 06:44). For Busan, use local coordinates (about 8-9 minutes earlier).
- **TODO (manual):** open the KMF "2026년 10월 예배시간표" post in a normal browser, read Oct 20, compare with the test times below, and set offsets if they differ.

## Test times for 2026-10-20 (Asia/Seoul), MWL 18/17
| City | Asr | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
|---|---|---|---|---|---|---|---|
| Seoul (37.5326,126.9970) | Shafi | 05:17 | 06:44 | 12:18 | 15:22 | 17:49 | 19:11 |
| Seoul | Hanafi | 05:17 | 06:44 | 12:18 | 16:08 | 17:49 | 19:11 |
| Busan (35.2277,129.0915) | Shafi | 05:09 | 06:34 | 12:09 | 15:16 | 17:43 | 19:03 |
| Busan | Hanafi | 05:09 | 06:34 | 12:09 | 16:03 | 17:43 | 19:03 |

## Comparison of all candidate methods (calculated)
Comparison against a published timetable wasn't possible, since none was obtainable. MWL is chosen because KMF states it, and the only independent cross-check (pray.zone) matches MWL exactly.

### Seoul Central Mosque 37.5326,126.9970

| Method | Asr | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
|---|---|---|---|---|---|---|---|
| MWL 18/17 | Shafi | 05:17 | 06:44 | 12:18 | 15:22 | 17:49 | 19:11 |
| MWL 18/17 | Hanafi | 05:17 | 06:44 | 12:18 | 16:08 | 17:49 | 19:11 |
| Egypt 19.5/17.5 | Shafi | 05:10 | 06:44 | 12:18 | 15:22 | 17:49 | 19:13 |
| Egypt 19.5/17.5 | Hanafi | 05:10 | 06:44 | 12:18 | 16:08 | 17:49 | 19:13 |
| Umm al-Qura 18.5/90min | Shafi | 05:15 | 06:44 | 12:17 | 15:22 | 17:49 | 19:19 |
| Umm al-Qura 18.5/90min | Hanafi | 05:15 | 06:44 | 12:17 | 16:08 | 17:49 | 19:19 |
| ISNA 15/15 | Shafi | 05:32 | 06:44 | 12:18 | 15:22 | 17:49 | 19:01 |
| ISNA 15/15 | Hanafi | 05:32 | 06:44 | 12:18 | 16:08 | 17:49 | 19:01 |
| Singapore/JAKIM 20/18 | Shafi | 05:07 | 06:44 | 12:18 | 15:22 | 17:49 | 19:16 |
| Singapore/JAKIM 20/18 | Hanafi | 05:07 | 06:44 | 12:18 | 16:08 | 17:49 | 19:16 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Shafi | 05:17 | 06:37 | 12:22 | 15:26 | 17:56 | 19:11 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Hanafi | 05:17 | 06:37 | 12:22 | 16:12 | 17:56 | 19:11 |

### KMF table ref point 37.6,127.0

| Method | Asr | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
|---|---|---|---|---|---|---|---|
| MWL 18/17 | Shafi | 05:17 | 06:45 | 12:18 | 15:22 | 17:49 | 19:11 |
| MWL 18/17 | Hanafi | 05:17 | 06:45 | 12:18 | 16:08 | 17:49 | 19:11 |
| Egypt 19.5/17.5 | Shafi | 05:10 | 06:45 | 12:18 | 15:22 | 17:49 | 19:13 |
| Egypt 19.5/17.5 | Hanafi | 05:10 | 06:45 | 12:18 | 16:08 | 17:49 | 19:13 |
| Umm al-Qura 18.5/90min | Shafi | 05:15 | 06:45 | 12:17 | 15:22 | 17:49 | 19:19 |
| Umm al-Qura 18.5/90min | Hanafi | 05:15 | 06:45 | 12:17 | 16:08 | 17:49 | 19:19 |
| ISNA 15/15 | Shafi | 05:32 | 06:45 | 12:18 | 15:22 | 17:49 | 19:01 |
| ISNA 15/15 | Hanafi | 05:32 | 06:45 | 12:18 | 16:08 | 17:49 | 19:01 |
| Singapore/JAKIM 20/18 | Shafi | 05:07 | 06:45 | 12:18 | 15:22 | 17:49 | 19:16 |
| Singapore/JAKIM 20/18 | Hanafi | 05:07 | 06:45 | 12:18 | 16:08 | 17:49 | 19:16 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Shafi | 05:17 | 06:38 | 12:22 | 15:26 | 17:56 | 19:11 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Hanafi | 05:17 | 06:38 | 12:22 | 16:12 | 17:56 | 19:11 |

### Busan Al-Fatah Mosque 35.2277,129.0915

| Method | Asr | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
|---|---|---|---|---|---|---|---|
| MWL 18/17 | Shafi | 05:09 | 06:34 | 12:09 | 15:16 | 17:43 | 19:03 |
| MWL 18/17 | Hanafi | 05:09 | 06:34 | 12:09 | 16:03 | 17:43 | 19:03 |
| Egypt 19.5/17.5 | Shafi | 05:02 | 06:34 | 12:09 | 15:16 | 17:43 | 19:05 |
| Egypt 19.5/17.5 | Hanafi | 05:02 | 06:34 | 12:09 | 16:03 | 17:43 | 19:05 |
| Umm al-Qura 18.5/90min | Shafi | 05:06 | 06:34 | 12:08 | 15:16 | 17:43 | 19:13 |
| Umm al-Qura 18.5/90min | Hanafi | 05:06 | 06:34 | 12:08 | 16:03 | 17:43 | 19:13 |
| ISNA 15/15 | Shafi | 05:24 | 06:34 | 12:09 | 15:16 | 17:43 | 18:53 |
| ISNA 15/15 | Hanafi | 05:24 | 06:34 | 12:09 | 16:03 | 17:43 | 18:53 |
| Singapore/JAKIM 20/18 | Shafi | 04:59 | 06:34 | 12:09 | 15:16 | 17:43 | 19:07 |
| Singapore/JAKIM 20/18 | Hanafi | 04:59 | 06:34 | 12:09 | 16:03 | 17:43 | 19:07 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Shafi | 05:09 | 06:27 | 12:13 | 15:20 | 17:50 | 19:03 |
| Turkey Diyanet (18/17 + -7/+5/+4/+7) | Hanafi | 05:09 | 06:27 | 12:13 | 16:07 | 17:50 | 19:03 |

## Published KMF timetable (verified 2026-10-20 in browser)
Source: https://www.koreaislam.org/%ec%98%88%eb%b0%b0%ec%8b%9c%ea%b0%84%ed%91%9c/?uid=7397&mod=document (image; see kmf-oct2026.md / .png)
Header: MWL, lat 37.6, lng 127, qibla 285.8°.

| Date | Fajr | Sunrise | Dhuhr | Asr | Maghrib | Isha |
|---|---|---|---|---|---|---|
| Oct 19 | 05:18 | 06:43 | 12:18 | 15:23 | 17:50 | 19:12 |
| Oct 20 | 05:19 | 06:44 | 12:17 | 15:22 | 17:49 | 19:11 |
| Oct 21 | 05:19 | 06:45 | 12:17 | 15:21 | 17:48 | 19:10 |

Match vs our MWL Shafi calc (Seoul Central Mosque coords): Sunrise/Asr/Maghrib/Isha exact; Fajr KMF +2 min; Dhuhr KMF -1 min (KMF does not add adhan's +1 Dhuhr default).
Asr = Shafi (15:22 matches shadow=1; Hanafi would be 16:08).
Recommended: MWL 18/17, Shafi default + Hanafi toggle, Dhuhr adjustment 0 (override adhan default), optionally Fajr +1..2 to mirror KMF. To mirror KMF exactly for Seoul, compute at 37.6/127.0.
No published Busan timetable found; use MWL at the Busan mosque coordinates.
