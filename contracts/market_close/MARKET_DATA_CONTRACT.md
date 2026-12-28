# Snowshagal Market Close 데이터 계약

## 목적과 범위

이 계약은 개인용 글로벌 시장/KRX 대시보드가 Snowshagal 홈페이지의 **Market Close / EOD Snapshot**에 전달할 공개 JSON 형식을 고정한다. 실시간 시세 API가 아니며, 한국시장 거래일의 검증된 마감본만 `latest.json`으로 승격한다.

- 현재 버전: `1.2.0` (수신 측은 `1.0.1`·`1.1.0`·`1.2.0`을 모두 읽는다. 기존 payload는 마이그레이션하거나 다시 쓰지 않는다.)
- 정식 스키마: `market_close.schema.json`
- 실제 형식 예제: `market_close.example.json`(1.1.0), `market_close.example.v1.2.0.json`(1.2.0 · 5거래일 partial·업종/테마 unavailable)
- 운영 출력: `data/market_close/YYYY-MM-DD.json`, `data/market_close/latest.json`
- 제외 데이터: LME 구리, LME 알루미늄
- 금지 데이터: API key, token, credential, password, cookie 등 인증정보

## 버전 정책

계약 필드의 추가·삭제·이름 변경·단위 변경·의미 변경 시 반드시 다음 세 위치를 함께 갱신한다.

1. Exporter의 `SCHEMA_VERSION`
2. `market_close.schema.json`의 `$id`와 `meta.schema_version.const`
3. 이 문서와 `market_close.example.json`

호환되지 않는 변경은 major, 기존 필드를 유지한 선택 필드 추가는 minor, 의미를 바꾸지 않는 문서·검증 보완은 patch를 올린다. Snowshagal 수신 측은 알 수 없는 major 버전을 거부해야 한다.

## 생성 및 승격 규칙

Windows 작업 스케줄러가 14:00, 14:05, 14:10, 14:15, 14:20 ICT에 독립 실행형 Export 명령을 호출한다. 한국 PC 시간대에서도 동일한 실제 시각에 실행되도록 16시 보조 트리거가 함께 등록되며, 실행 파일 내부에서 실제 `Asia/Bangkok` 시각을 다시 검사한다.

예약 시각에 PC가 종료·절전 상태였던 경우를 위해 부팅 트리거와 사용자 로그온 트리거를 함께 등록한다. 두 복구 트리거는 네트워크 초기화를 기다리도록 정확히 2분(`PT2M`) 지연되며, 작업 설정의 `StartWhenAvailable`도 활성화한다.

- 14:00 ICT 이전 복구 호출: 즉시 종료하고 파일을 만들지 않는다.
- 14:00 ICT 이후 복구 호출: 같은 날짜 `final`이 없을 때만 KOSPI 거래일을 캐시 또는 Provider로 먼저 확인한다.
- 주말: Provider를 호출하기 전에 종료한다.
- 평일 휴장일: 확인된 최근 KOSPI 거래일이 대상일과 다르면 종료하며 날짜 파일을 만들지 않는다.
- 네트워크 초기화 중 거래일 확인 실패: 날짜 파일을 만들지 않고 실패 코드로 종료한다. Task Scheduler가 5분 간격으로 최대 3회 재시도한다.
- 거래일 확인 성공: 기존 Provider/Collector 수집과 전체 final 검증을 수행한다. 불완전하면 `latest.json`을 변경하지 않는다.
- 22:00 ICT 이후에는 한국이 다음 날짜이므로 예약 실행의 `market_date`는 KST 날짜가 아닌 ICT 날짜를 사용한다.
- 부팅과 로그온이 동시에 발생해도 `MultipleInstances=IgnoreNew`와 기존 final 잠금으로 중복 실행·덮어쓰기를 방지한다.

각 시도는 대시보드와 동일한 Provider, `MarketService`, KRX Collector 및 캐시 검증을 사용한다.

- 검증 실패: 날짜별 파일을 `status=incomplete`로 기록하거나 갱신한다. `latest.json`은 절대 변경하지 않는다.
- 검증 성공: 날짜별 파일을 `status=final`로 기록하고, 기존 latest보다 같거나 최신 날짜일 때만 `latest.json`을 원자적으로 교체한다.
- 확정본 불변성: 같은 `market_date`의 날짜별 파일이 이미 `final`이면 예약 실행과 일반 실행은 데이터 재수집 및 날짜별 파일/`latest.json` 쓰기를 모두 건너뛴다.
- 허용되는 자동 승격은 `incomplete → final`뿐이다. `final → final` 재생성은 명시적인 `--force`에서만 허용한다.
- 과거 날짜를 강제로 재생성해도 더 최신인 `latest.json`을 되돌리지 않는다.
- 쓰기 방식: 임시 파일 작성 → JSON 재파싱 → `os.replace` 원자적 교체.

## 데이터 흐름

```text
네이버 지수 / Yahoo / 네이버 하나은행 / KRX 공개자료
                         │
                         ▼
기존 Provider와 Collector의 날짜·상태·산식 검증
                         │
                         ▼
MarketSnapshot + KrxMarketOverviewResult + KrxReportResult + KrxGroupsSnapshot
             ├──────────────► 기존 UI / Excel
             └──────────────► MarketCloseExporter
                                      │
                                      ▼
                         YYYY-MM-DD.json / latest.json
```

Exporter는 원천 웹 페이지를 직접 파싱하지 않는다. UI와 TXT 저장 경로가 사용하는 검증 완료 객체만 명시적으로 직렬화한다. 업종·테마는 `KrxGroupCollector.fetch_snapshot()`이 KRX 공식 최신 거래일을 요청 `market_date`와 대조한 뒤 전달한다.

## 최종 확정 조건

`meta.status=final`이 되려면 다음 조건을 모두 통과해야 한다.

- 14개 공개 시장 항목에 최종값과 미래가 아닌 `source_date`가 존재
- KOSPI·KOSDAQ의 `actual_date`가 `market_date`와 정확히 일치
- KOSPI·KOSDAQ이 장중 상태가 아니며 OHLC 논리 검증 통과
- USD/KRW·JPY/KRW의 당일 하나은행 고시 매매기준율(15:30 KST 이전 마지막 회차) 확정
- KOSPI·KOSDAQ·KOSPI200선물 투자자 수급이 모두 당일 `확정`
- KOSPI·KOSDAQ 시장 폭이 모두 당일 `확정`
- 최근 누적 수급이 당일 종료 기준 정확히 5개 거래일·9개 조합
- KOSPI·KOSDAQ 거래대금이 당일 `확정`
- 수급 집중도(`market_internals.concentration`)는 final 필수 항목이 아니다. KRX 종목별 투자자 표는 16시 이후 공개되고 애프터마켓 누적이 계속 반영되어 정규장 값이 없으므로, 정규장 확정분이 없으면 빈 객체 `{}`로 둔다(16:05 이후 값을 정규장 값으로 넣지 않는다).
- KOSPI200 현물·선물·Basis와 차익·비차익·전체 프로그램이 당일 `확정`
- KOSPI·KOSDAQ 공매도 요약과 TOP5 원자료가 당일 확정
- 시가총액 상위 10개가 모두 당일 정규장 종가 확정
- KRX 업종 최소 40개와 공식 테마 최소 35개가 존재하고, 지수 코드가 각 배열 안에서 유일하며 기준일이 `market_date`와 일치

검증 실패 원인은 `validation.errors`에 기록한다. 전 거래일 KRX 값은 당일 값으로 승격되지 않는다.

위 조건은 `1.0.1`·`1.1.0` final의 규칙이며 그대로 유지한다. `1.2.0`은 아래 HARD/SOFT 규칙을 따른다.

### 1.2.0 HARD / SOFT 섹션

**HARD** — 하나라도 확정 불가면 `status=final`이 될 수 없고 게시하지 않는다.

| 섹션 | payload 위치 |
|---|---|
| INDEX | `indices.KOSPI`, `indices.KOSDAQ` |
| TOP10 | `market_cap_top10` (10개) |
| TURNOVER | `market_internals.turnover.KOSPI`/`KOSDAQ` |
| INVESTOR | `krx_investor_trading.markets.KOSPI`/`KOSDAQ` |
| PROGRAM | `program_basis.program_trading` 차익·비차익·전체 |
| SHORT | `short_selling.market_summary`, `top5_by_value` 5개 |
| FUTURES | `krx_investor_trading.markets.KOSPI200선물`, `program_basis.basis` |


**SOFT** — 최근 5거래일 수급, KRX 업종·테마, 글로벌·24시간 지표, 시장 폭, 종목 순위(선택). 실패해도 Market Close 전체는 `final`일 수 있다. 대신 `section_status`에 상태를 밝히고, 빈 섹션은 stale 값으로 채우지 않는다.

```json
"section_status": {
  "five_day_flows": {"status": "partial", "reason": "missing_session", "expected_sessions": 5, "available_sessions": 4, "missing_sessions": ["2026-09-22"]},
  "krx_groups": {"status": "unavailable", "reason": "source_validation_failed"},
  "global_indicators": {"status": "complete", "reason": null, "unavailable": []},
  "market_breadth": {"status": "complete", "reason": null},
  "stock_rankings": {"status": "complete", "reason": null}
}
```

- 상태 어휘는 `complete`·`partial`·`unavailable`뿐이다(KRX 업종·테마, 시장 폭, 종목 순위는 `complete`·`unavailable`). `complete`이면 `reason=null`, 그 밖에는 사유가 필수다.
- 사유 어휘: `missing_session`, `source_validation_failed`, `source_unavailable`, `stale_source_date`, `replay_without_stored_source`.
- **최근 5거래일**: 5거래일이 모두 있을 때만 `recent_5d_flows`에 누적 숫자를 싣는다. `partial`(확보 1~4일, 확보+누락=5)이나 `unavailable`(0일)이면 `markets={}`, `used_trading_days=0`이다. 4일 합계는 5거래일 누적이 아니므로 그 자리에 넣지 않는다. 화면은 "데이터 불완전 · 4/5 거래일 확보 · 9월 22일 데이터 없음"처럼 확보 상태만 표시한다.
- **KRX 업종·테마**: KRX 응답이 자체 검증에 실패하거나 없으면 `krx_groups=null`, `status=unavailable`. 다른 날짜 값을 대신 쓰지 않는다.
- **글로벌·24시간 지표**(NASDAQ·DOW·S&P 500·SOX·VIX·US10Y·USD/KRW·JPY/KRW·DXY·WTI·GOLD·BITCOIN): 실패하거나 기준일이 맞지 않는 지표는 `global_indicators.unavailable`에 적고, 해당 객체는 값·`source_date`가 모두 `null`인 `data_state=unavailable`로 싣는다. 목록에 없는 지표는 기존 기준일 규칙을 그대로 통과해야 한다. KOSPI·KOSDAQ은 SOFT가 아니다.
- **시장 폭**: `complete`이면 KOSPI·KOSDAQ 모두 `source_date=market_date`. 확인하지 못하면 `market_breadth={}`, `status=unavailable`. 다른 날짜 값이나 오래된 숫자로 채우지 않는다. 화면은 숫자 대신 "이날 시장 폭 데이터 없음"을 표시한다.
- **종목 순위**(`stock_rankings`, 선택): `complete`이면 그 거래일의 순위 객체, 확인하지 못하면 `stock_rankings=null`, `status=unavailable`. 2026-11-23 이전 기록에는 섹션과 상태가 모두 없다. 섹션을 실으면 상태도 있어야 한다. 아래 "종목 순위" 참고.
- `section_status`는 1.2.0에만 있다. 1.0.1·1.1.0 payload에 이 필드가 있으면 기존처럼 계약에 없는 필드로 거부한다.

### 정규장 복원 불가 세부값 (schema 1.1.0 호환)

정규장 확정 원천(15:31~15:39 KST 휴장 구간 스냅샷)을 놓친 날의 복구본은 애프터마켓이 섞인 현재값으로 채우지 않고 다음처럼 표기한다.

- `krx_investor_trading.markets.*.investors.*.sell`/`buy`: `null` 허용. `net_buy`는 정규장 순매수 원천이 있을 때만 싣는다.
- `short_selling.market_summary.*`와 `top5_*[]`의 `total_volume`, `total_value_won`, `short_volume_ratio`, `short_value_ratio`: `null` 허용. 공매도 수량·금액은 정규장 기준으로 확인된 경우에만 싣는다.
- `short_selling.top5_by_ratio`: 정규장 거래대금이 없으면 비중 순위를 만들 수 없으므로 빈 배열 허용.
- 해당 객체의 `data_state`에 확정된 항목과 `unavailable` 항목을 명시한다. 화면은 `null`을 `--` 또는 `정규장 기준 값 없음`으로 표시하고 0으로 표시하지 않는다.

## 최상위 구조

| 필드 | 의미 |
|---|---|
| `meta` | 시장 기준일, 생성시각, 시간대, 상태, 계약 버전 |
| `indices` | KOSPI, KOSDAQ, NASDAQ, DOW, SP500 (+ 선택: NIKKEI225, SHANGHAI, TAIEX) |
| `rates_fx_volatility` | SOX, VIX, US10Y, USDKRW, JPYKRW, DXY (+ 선택: CNYKRW, EURKRW, USDJPY, VKOSPI) |
| `commodities_crypto` | WTI, GOLD, BITCOIN (+ 선택: BRENT, COMEX_COPPER, SILVER, NATGAS) |
| `krx_investor_trading` | 3개 시장 × 외국인·기관·개인의 매도/매수/순매수 |
| `recent_5d_flows` | 최근 5거래일 누적 순매수 |
| `market_breadth` | 상한가·상승·보합·하락·하한가와 상승/하락 비율 |
| `program_basis` | KOSPI200 현·선물, Basis, 만기, 프로그램 3구분 |
| `market_internals` | 시장 거래대금과 외국인·기관 매수/매도 집중도 |
| `short_selling` | 시장 요약, 거래대금 TOP5, 비중 TOP5 |
| `market_cap_top10` | KOSPI·KOSDAQ 통합 시가총액 상위 10 |
| `krx_groups` | KRX 공식 업종 전체와 공식 테마 전체. v1.1.0부터 필수 |
| `stock_rankings` | 시장별 상승률·하락률·거래대금 상위 5종목, 52주 신고가·신저가 종목 수 (선택, 2026-11-23부터) |
| `validation` | 최종 승격 여부와 실패 사유 |

### 2026-11 추가 지표 (선택 항목)

| 코드 | 원천 | 섹션 | 기준일 |
|---|---|---|---|
| CNYKRW | 하나은행 고시 매매기준율(15:30 이전 마지막 회차, 네이버) + Yahoo `CNYKRW=X` | `rates_fx_volatility` | 당일 |
| EURKRW | 하나은행 고시 매매기준율(15:30 이전 마지막 회차, 네이버) + Yahoo `EURKRW=X` | `rates_fx_volatility` | 당일 |
| USDJPY | Yahoo `JPY=X` | `rates_fx_volatility` | 당일 |
| BRENT | Yahoo `BZ=F` | `commodities_crypto` | 당일 |
| COMEX_COPPER | Yahoo `HG=F` (COMEX, $/lb) | `commodities_crypto` | 당일 |
| SILVER | Yahoo `SI=F` | `commodities_crypto` | 당일 |
| NATGAS | Yahoo `NG=F` | `commodities_crypto` | 당일 |
| VKOSPI | 한국거래소 KRX Index 코스피 200 변동성지수(`index.krx.co.kr`, 파생상품지수) | `rates_fx_volatility` | 당일 |
| NIKKEI225 | Yahoo `^N225` (도쿄, 15:30 JST = 15:30 KST 마감) | `indices` | 현지 최근 거래일 |
| SHANGHAI | Yahoo `000001.SS` (상해종합, 15:00 CST = 16:00 KST 마감). Yahoo가 그날 종가를 아직 확정하지 않았으면 텐센트 증권 `sh000001` | `indices` | 현지 최근 거래일 |
| TAIEX | Yahoo `^TWII` (대만 가권, 13:30 CST = 14:30 KST 마감) | `indices` | 현지 최근 거래일 |

- schema 1.2.0 안에서 `properties`에만 있고 `required`에는 없다. 이 지표가 생기기 전 기록과 그 재구성(replay)은 키 자체가 없고, 그대로 유효하다.
- 키가 있으면 다른 글로벌 지표와 같은 기준일·`section_status.global_indicators` 규칙을 따른다(수신 측 `functions/api/market/_freshness.js`의 `carriesInstrument`). partial/unavailable 개수는 payload가 실은 지표만 센다. 실지 않은 코드를 `unavailable`에 적으면 거부한다.
- `COMEX_COPPER`는 LME 구리(`COPPER`, 수집기 데스크톱 전용)와 다른 시장이다. LME 값은 여전히 Market Close에 들어가지 않는다.
- `VKOSPI`(2026-11-22 추가)는 코스피200 옵션으로 계산하는 KRX 지수다. 값은 그 거래일 파생상품 정규장 마감(15:45 KST) 종가이고, 수집기는 16:00 KST(수능일 17:00) 이후에만 그날 값으로 받는다. `source_date`는 그 거래일이다. 다른 선택 지표처럼 SOFT라서 실패해도 Market Close final을 막지 않고 `global_indicators.unavailable`에 적힌다.
- `NIKKEI225`·`SHANGHAI`·`TAIEX`(2026-11-22 추가)는 아시아 주요 지수의 현지 정규장 종가다. `source_date`는 **KRX 기준일 당일 또는 그 이전의 가장 최근에 끝난 현지 거래일**이다. 현지 휴장일(예: 2026-11-23 일본 근로감사의 날)에는 직전 현지 거래일 종가를 그 날짜로 싣는다. 현지 달력은 두지 않으므로 수신 측은 `source_date`가 기준일보다 늦지 않고 14일 넘게 이르지 않은지만 검사한다. 그날 현지 장이 열렸는데 아직 끝나지 않았으면(현지 마감 시각 전이거나 Yahoo 최종값 시각이 마감 전) 직전 종가로 대신하지 않고 unavailable로 둔다. `previous_close`는 직전 현지 거래일 종가이고 `change`·`change_pct`는 그 대비다. SOFT이며 `global_indicators.unavailable`에 적힐 수 있다.
  - SHANGHAI만 예외가 있다(2026-11-25). 상해 종가 동시호가(14:57~15:00 CST) 뒤 Yahoo는 16:20 KST쯤에야 종가를 확정하므로, 16:05 KST 기록 때 Yahoo가 아직 마감 전이면 수집기가 같은 세션의 종가를 텐센트 증권 실시간 시세에서 읽는다. 텐센트 시각의 날짜가 그날이고 15:01 CST 이후이며 전일 종가가 Yahoo 직전 세션 종가와 같을 때만 받고, 아니면 unavailable이다. 그때 `source`는 `텐센트 증권 실시간 시세 · sh000001`이다.

## 종목 순위 (stock_rankings)

2026-11-23에 schema 1.2.0 안의 선택 섹션으로 추가했다(`properties`에만 있고 `required`에는 없다). KOSPI·KOSDAQ 각각:

| 필드 | 의미 |
|---|---|
| `top_gainers` | 상승률 상위 최대 5종목(모두 상승, 등락률 내림차순) |
| `top_losers` | 하락률 상위 최대 5종목(모두 하락, 등락률 오름차순) |
| `top_turnover` | 거래대금 상위 최대 5종목(거래대금 내림차순) |
| `new_high_52w` / `new_low_52w` | 그날 장중 52주 최고가·최저가를 새로 쓴 종목 수 |

- 종목 객체: `rank`(1부터), `ticker`(6자), `name`, `close`(원), `change_pct`(KRX 전일 종가 대비 %), `trading_value_won`, `price_limit`(`upper`·`lower`·`null`).
- 대상은 주식 종목(네이버 `stockEndType=stock`)뿐이다. ETF·ETN은 빼고 우선주는 포함한다. 그날 오른 종목이 5개보다 적으면 목록도 짧다(0~5개).
- 원천: 네이버 금융 국내주식 순위 목록(상승·하락·거래대금 상위·52주 신고가·신저가). 수집기는 장 마감 5분 뒤부터 정규장 스냅샷 구간 끝까지(15:35~15:39 KST, 수능일 16:35~16:39)만 저장한다. 15:40부터는 NXT 애프터마켓·시간외 체결이 목록 가격과 등락률을 바꾸고, 마감 직후 몇 분은 목록 값·순서가 아직 자리 잡지 않기 때문이다(2026-11-23 실측: 15:31:46과 15:32:57 두 캡처 사이 약 4,300항목 중 42개의 종가·등락률이 달랐고, 첫 캡처의 코스피 상승률 상위는 정렬 전이었다). 이 구간의 목록 값은 KRX 15:30 종가·거래량·공식 등락률과 같다(2026-11-20 저장 스냅샷으로 대조).
- 목록에 실은 종목(시장별 최대 15개)은 모두 KRX 15:30 분봉(네이버 KRX 분봉, `stockExchangeType=KRX`)의 종가·누적 거래량과 같아야 한다. 거래량이 같다는 것은 거래대금이 KRX 정규장 값(NXT 미포함)이라는 뜻이다. 하나라도 다르거나 분봉을 받지 못하면 섹션 전체를 `unavailable`(`source_validation_failed`)로 둔다.
- 상·하한가에 묶여 종가 단일가가 체결되지 않은 종목은 15:30~15:39 분봉이 없다(예: 2026-11-20 타임X AI, 마지막 체결 15:16). 이때는 그날 정규장 시작부터 15:30 전까지의 마지막 KRX 분봉을 쓰되, 역시 종가·누적 거래량이 목록과 같아야 한다. 거래량이 같으면 그 뒤 체결이 없었으므로 마지막 정규장 체결가가 공식 종가다. 15:40 이후 목록은 시간외 체결로 거래량이 달라져 걸러진다.
- `new_high_52w`·`new_low_52w`는 네이버 금융 52주 신고가·신저가 목록의 주식 종목 수(장중 기준)다. 종목별 분봉 대조는 하지 않고, 같은 구간의 두 캡처가 같을 때만 싣는다. 화면은 숫자 옆에 "장중 기준 · 네이버 금융 집계"(EN "intraday · Naver Finance count")로 밝힌다(owner 결정 2026-11-23: 라벨을 붙여 유지).
- 16:05 export는 마지막 두 캡처에서 만든 섹션이 같을 때만 `complete`로 싣는다. 캡처가 둘보다 적으면 `missing_session`, 서로 다르거나 검증에 실패하면 `source_validation_failed`로 `unavailable`이다. 다른 날짜 값으로 채우지 않는다.
- `source_date`는 `meta.market_date`와 같고 `as_of`(마지막 캡처 시각)는 그날(KST)이어야 한다(수집기는 15:35~15:39 캡처만 쓴다). 수신 측은 순위가 1부터 차례인지, 목록 안 중복 종목, 정렬 방향, 상승/하락 부호를 다시 검사한다(`functions/api/market/_shared.js`의 `validateStockRankings`).
- 화면: 오늘 화면과 날짜별 기록에서 "시장 폭" 바로 다음 섹션 "등락률 · 거래대금 상위 종목"(EN "Top Movers & Most Traded"). 영문 페이지는 영문명이 없는 종목을 종목코드로 표시한다.

## KRX 업종·테마

`krx_groups.sectors`와 `krx_groups.themes`는 순위 요약이 아니라 해당 거래일에 KRX가 제공한 전체 목록이다. 2026-08-28 회귀 기준은 업종 46개·테마 39개이며, KRX 분류 개편 가능성 때문에 이 숫자를 영구 계약 상수로 고정하지 않는다.

- 공통 필드: `index_code`, `name`, `close`, `change`, `change_pct`, `source_date`, `retrieved_at`, `source`
- 업종만 `market`을 가지며 값은 `KOSPI` 또는 `KOSDAQ`이다.
- 테마는 KRX 공식 테마지수 자체이므로 KOSPI/KOSDAQ 시장값을 임의로 붙이지 않는다.
- `index_code`는 KRX 공식 지수 ID이고 배열 안에서 유일해야 한다.
- `source_date`는 반드시 `meta.market_date`와 같고 `source`는 항상 `KRX`다.
- 숫자는 유한한 JSON number여야 하며 빈 이름·빈 코드는 허용하지 않는다.
- 기존 날짜별/주간 TXT는 계속 생성하지만 홈페이지의 데이터 원천은 Snapshot JSON이다.
- 향후 홈페이지 1W/1M 등 기간 집계는 각 거래일 Daily Snapshot을 누적해 계산하며, 주간 TXT를 primary source로 사용하지 않는다.

Snowshagal 수신 측은 기존 v1.0.1 payload에 `krx_groups`가 없어도 게시·저장·조회할 수 있어야 한다. v1.1.0 payload에는 `krx_groups`가 반드시 있어야 한다.

## 시장 항목 의미

모든 시장 항목은 같은 공통 형태를 사용한다.

- `close`: 해당 항목의 마감 기준값. 원화 환율은 네이버 금융에 실린 하나은행 고시 매매기준율 가운데 15:30 KST 이전 마지막 회차 값이다. 서울 외환시장 15:30 기준가나 서울외국환중개 공식 매매기준율과 다른 숫자다.
- 원화 환율의 `change`·`change_pct`: 수집기 값은 Yahoo 현재가 − 전일 고시값(서로 다른 계열)이다. 사이트는 저장된 기록을 읽을 때 `close − previous_close`로 다시 계산한다(`normalizeKrwPairs`, 2026-11-26).
- `current`: 대시보드 카드의 큰 숫자와 동일한 최종 전달값. 환율은 Yahoo 장중/최근값일 수 있어 `close`와 다를 수 있다.
- `change`, `change_pct`: 대시보드가 표시하는 `current - previous_close` 산식을 그대로 사용한다.
- `open`, `high`, `low`: 현재 `MarketSnapshot` 보유값. 제공되지 않으면 `null`이다.
- `source_date`: 해당 시장 값의 실제 거래일. 해외시장은 한국 `market_date`보다 이전일 수 있다.
- `as_of`: 시장 값의 기준일 또는 환율 15:30 기준시각.
- `retrieved_at`: 대시보드가 값을 받은 시각.
- `data_state`: `final_close`, `intraday`, `unavailable` 중 하나.
- `is_cached`: 동일한 검증 완료값을 캐시에서 재사용했는지 표시한다.

해외시장 휴장일 차이를 감추기 위해 `source_date`를 절대 `market_date`로 덮어쓰지 않는다.

## 홈페이지 표시 규칙

Snowshagal의 Market Close 화면은 다음 우선순위를 고정 규칙으로 사용한다.

| 대상 | 표시값 | 상태·일자 표시 규칙 |
|---|---|---|
| KOSPI·KOSDAQ | `close` | `meta.status=final`, `source_date=market_date`, `data_state=final_close`인 값만 한국시장 종가로 표시한다. `current`를 종가 대신 사용하지 않는다. |
| 글로벌 지수·금리·변동성·원자재·가상자산 | 한국시장 마감 시점에 payload가 보유한 최근 이용 가능 값 | `data_state=final_close`이면 `close`를 **최근 종가**로 표시하고 실제 `source_date`를 함께 보존한다. `data_state=intraday`이면 `current`를 **장중/최근값**으로 표시하며 종가라고 표기하지 않는다. `as_of`를 기준시각 또는 툴팁에 노출한다. |
| 해외 휴장 또는 거래일 불일치 | `source_date` 기준 최근값 | `source_date`가 `market_date`와 다르면 **최근 거래일 종가(YYYY-MM-DD)**처럼 실제 거래일을 명시한다. 한국 날짜로 치환하지 않는다. |
| USD/KRW·JPY/KRW | `close`가 하나은행 고시 매매기준율(15:30 이전 마지막 회차) | 사이트 표기는 「하나은행 고시」. `current`를 함께 보여줄 경우 **현재 장중값**으로 별도 라벨링한다. 고시값과 장중값을 혼합하지 않는다. |
| `data_state=unavailable` 또는 값이 `null` | `--` | 이전값을 당일 값처럼 대체하지 않는다. `source_date`/`as_of`가 있으면 데이터 기준정보만 보존한다. |

`as_of`는 값의 기준시각이고 `retrieved_at`은 수집시각이다. 홈페이지는 수집시각이 늦다는 이유로 장중값을 종가로 승격해서는 안 된다.

## 숫자 단위와 formatter 규칙

아래 규칙은 원본 JSON 값에 다시 단위 변환이 중복 적용되는 것을 방지하기 위한 고정 계약이다.

| 필드/패턴 | JSON 원시 단위 | 의미 예시 | 홈페이지 formatter |
|---|---|---|---|
| `krx_investor_trading.unit`, `recent_5d_flows.unit` | `KRW billion` | `-3676` = `-3,676십억원` = `-3.676조원` | 원화 표시는 `value × 1,000,000,000`원으로 환산한 뒤 조/억원 단위로 축약한다. 이미 원 단위인 `*_won`과 혼용하지 않는다. |
| `*_won` | 원(KRW) | `2939900000000` = `2조 9,399억원` | 원시값을 그대로 원으로 간주해 조/억원을 붙인다. 추가로 10억을 곱하지 않는다. |
| `change_pct` | 퍼센트 포인트 값 | `1.25` = `+1.25%`, `-0.4` = `-0.40%` | 100을 곱하지 않고 `%`만 붙인다. 부호와 계약된 소수 자릿수를 적용한다. |
| `*_ratio`, `ratio` 성격 필드 | 0~1 비율 | `0.25` = `25%` | 화면에서만 100을 곱해 `%`로 표시한다. JSON 원시값은 0~1로 유지한다. 단, 거래대금의 `ratio5`는 5일 평균 대비 배수이므로 0~1 제한 비율이 아니다. |
| `close`, `current`, `change`, `open`, `high`, `low`, `previous_close`, `basis` | 항목 고유 단위 | 지수 포인트, 달러, 원, %, bp 등 | 자산별 기존 대시보드 정밀도를 따른다. 계약 수신 단계에서 임의 환산하지 않는다. |
| 수량·순위·종목 수 | 정수 | `rise=600`, `rank=1` | 천 단위 구분기호만 적용하고 단위 변환하지 않는다. |

`change_pct`와 0~1 비율은 모두 화면에서는 `%`를 사용하지만 JSON 의미가 다르다. 전자는 이미 퍼센트 포인트 값이고, 후자는 100을 곱해야 하는 비율이다.

## 계산 규칙

- KRX 시장 투자자 수급과 5거래일 누적: `KRW billion`(십억원), 기존 KRX 메인 화면 정수값 그대로
- 거래대금·프로그램·공매도·시가총액·집중도 금액: 원(`*_won`)
- `change_pct`: 퍼센트 숫자(예: `1.25`는 `+1.25%`)
- `rise_ratio`, `fall_ratio`, 공매도 비중, 집중도: 0~1 비율(예: `0.25`는 `25%`)
- 상승 종목 수 `rise_count`: KRX 상승 종목 수 `rise` 그대로. KRX 상승에는 상한가가 이미 들어 있어 `upper_limit`을 더하지 않는다
- 하락 종목 수 `fall_count`: KRX 하락 종목 수 `fall` 그대로. 하한가가 이미 들어 있어 `lower_limit`을 더하지 않는다
- 상승·하락 비율의 분모는 `rise + flat + fall`이다. 이 수정 전(2026-12-23 이전) 게시본은 상한가·하한가를 한 번 더 더한 값이다. 사이트는 저장된 기록을 읽을 때 `rise`·`flat`·`fall`로 다시 계산한다(`normalizeBreadth`)
- 공매도 TOP5 정렬은 기존 UI와 동일하다.
  - 거래대금: `short_value_won` 내림차순, ticker 오름차순
  - 비중: `short_value_ratio` 내림차순, `total_value_won` 내림차순, ticker 오름차순

## 운영 명령

수동 생성:

```powershell
.\dist\시장지표 대시보드.exe --export-market-close --market-close-date 2026-08-24
```

이미 존재하는 같은 날짜의 `final`을 운영자가 의도적으로 재생성할 때만 다음 명령을 사용한다.

```powershell
.\dist\시장지표 대시보드.exe --export-market-close --market-close-date 2026-08-24 --force
```

예약 작업에는 `--force`를 절대 넣지 않는다.

자동 작업 등록 또는 갱신:

```powershell
powershell -ExecutionPolicy Bypass -File .\register_market_close_task.ps1
```

등록 결과에는 정시 트리거 10개와 2분 지연된 부팅·로그온 복구 트리거 2개가 포함되어야 한다. Task Scheduler의 **예약된 시작을 놓친 경우 가능한 한 빨리 작업 실행**은 `StartWhenAvailable`로 활성화된다.

Snowshagal 자동 전송 단계에서는 `MarketCloseExporter.export()`가 `final`을 반환한 직후, 또는 `data/market_close/latest.json`을 읽는 별도 uploader를 연결한다. Exporter에는 네트워크 전송 책임을 추가하지 않는다.
