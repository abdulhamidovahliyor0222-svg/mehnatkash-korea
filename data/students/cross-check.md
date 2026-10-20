# AI cross-check: Students hub (universities / scholarships / TOPIK)
Checked 2026-10-20 KST against official university pages/PDFs, Study in Korea, and the MOE TOPIK press release (via web search + fetch; box egress to .ac.kr times out).
Only concrete, checkable claims were scored. Vague ranges ("Sept–Oct 2026") were not counted as confirmed.

## Score per AI (checked claims that held up)
| AI | checked | confirmed | wrong / unverifiable | share confirmed |
|---|---|---|---|---|
| Perplexity | 27 | 23 | 4 | ~85% |
| Grok | 5 | 4 | 1 | ~80% (few concrete claims) |
| ChatGPT | 8 | 5 | 3 | ~62% |
| Gemini | 12 | 3 | 9 | ~25% |

## Agreed (and confirmed)
- TOPIK 2027 national schedule (PBT 110-115, IBT 17-22, Speaking 13-15): Gemini + Grok match each other and the MOE 2026-09-29 release.
- PNU Spring 2027 UG Oct 12-23, 2026 (Perplexity, Grok; official guide).
- PKNU Oct 12-Nov 13 (ChatGPT, Perplexity; Study in Korea portal).
- BUFS Sep 28-Oct 8 / Nov 23-Dec 4 (ChatGPT, Perplexity).
- JBNU Sep 21-Oct 2 / Nov 9-20 (ChatGPT, Perplexity).
- Inha UG Sep 30-Nov 5 (ChatGPT, Perplexity).
- GKS-U embassy track Sep 15-30, 2026 (Gemini, Grok; already in scholarships.csv).

## Conflicts
- Korea Univ Spring 2027 UG: Perplexity Aug 3-31 (official PDF ✓) vs Gemini Aug 11-Oct 23 (✗).
- Hanyang: Perplexity Sep 1-18 ✓ vs Gemini Sep 15-Oct 20 ✗.
- Sejong: Perplexity Sep 7-21 & Oct 22-Nov 13 ✓ vs Gemini Sep 15-Nov 15 ✗.
- SNU July 6-9: ChatGPT calls it graduate; official notice says undergraduate (Perplexity ✓).
- Tuition: Gemini ranges contradict official guides (SNU 3.0-6.5M vs official 2.44-5.04M; Sejong 3.8-5.8M vs 4.67-6.39M; Keimyung 2.8-4.2M vs 3.46-5.07M). Perplexity's figures matched.
- KAIST Fall 2027: Gemini "unannounced" vs official Regular Track Nov 10, 2026-Jan 14, 2027.
- Sejong TOPIK: Perplexity "TOPIK 3 general"; secondary summaries of the same guide disagree (3 vs 4 for most depts) -> left unverified.

## Wrong or unverifiable
- Perplexity: Yeungnam UG Oct 12-Nov 11 (not found on official page); Ajou grad Oct 7-Nov 25 (official GSIS page still shows 2026 cycle); Ulsan "UG Korean track Oct 19-Nov 6" (official dates found only for specialized grad schools).
- ChatGPT: Ajou GSIS Oct 12-Dec 18 (unverifiable); Ulsan labelling; SNU labelled graduate.
- Gemini: most windows are generic patterns; several URLs are Google-search redirects, not official pages; claims every school has 4 language terms Mar/Jun/Sep/Dec (not checked, generic); PNU "TOPIK 3+" misses the official TOPIK 5 rule for Uzbek nationals.
- Grok: gives ipsi.cnu.ac.kr for Chonnam (that is Chungnam National's domain).
- Search-engine trap: an uwayapply page was attributed to Yeungnam and Ulsan by search summaries, but its address (232 Gongneung-ro, Nowon-gu) is SeoulTech. Used only for SeoulTech, flagged.

## Key finding for Uzbek users
PNU Spring 2027 guide: applicants from Uzbekistan, Nepal, Mongolia, Vietnam need TOPIK 5 (or IELTS 7 / TOEFL iBT 85 for International Studies) regardless of department; extra bank-statement rule (by 2026-12-21). Only Perplexity flagged this.
