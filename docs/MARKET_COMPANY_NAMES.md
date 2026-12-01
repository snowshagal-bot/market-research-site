# Market 영문 회사명

영문 Market의 현재 세션과 날짜별 기록은 같은 표시 규칙을 쓴다. 먼저 검증된 기존 브랜드 표기와 원천의 영문 종목명을 보존한다. 이후 FSS DART 프로필의 활성 종목코드, DART 고유번호와 세션의 종목명이 모두 맞는 경우에 공식 영문명을 사용한다. 영문명을 확인할 수 없는 경우에는 종목코드를 표시한다. Market Close의 원본 날짜, 이름, 숫자, 종목코드와 D1 입력은 그대로 보존한다.

## 출처 및 이용 조건

OpenDART [고유번호](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019018)는 인증키가 필요한 ZIP/XML이다. `corp_code`(8자리), `corp_name`, `corp_eng_name`, `stock_code`(상장 종목코드), `modify_date`를 제공한다. [기업개황](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019002)의 공식 영문명 필드는 `corp_name_eng`이다. Calendar/Disclosure의 기존 회사명 수집기는 이 기업개황 API를 사용한다. Market에서 새로 상시 호출하는 작업은 없다.

운영 인증키를 사용하는 별도 수집기를 두지 않고, FSS의 [공개 영문 DART Company Profiles](https://englishdart.fss.or.kr/dsbc001/main.do)에서 Company Name (Korean), Company Name (English), Company Code, Market Listing 및 View filings의 고유번호를 대조했다. 기존 OpenDART 공시 레코드의 고유번호를 조회 힌트로 활용했다. 힌트가 없으면 DART 종목코드 검색에서 결과의 정확한 일치를 확인한 뒤 프로필에서 재검증했다. [공공데이터포털 기업개황 이용조건](https://www.data.go.kr/data/15034604/openapi.do)은 무료, 출처표시(공공누리 제1유형), 제3자 권리 포함으로 표시한다. [OpenDART 이용약관](https://opendart.fss.or.kr/intro/terms.do) 제16조도 권리와 이용자의 책임을 다룬다. 사용 범위는 기업 식별용 이름 및 코드이며 공개 Market 화면에 출처 링크를 표시한다.

## 2026-12-01 확보율

2026-08-25부터 2026-12-01까지 최종 Market Close 62개 세션을 읽기 전용으로 집계했다. 고유 종목은 종목코드와 당시 원천명의 조합이다. 전체 268개에서 공식 활성 프로필 259개를 찾았고 화면에 260개 영문명을 표시한다. 그중 230개는 이번에 적용한 DART 영문명, 18개는 기존 브랜드, 12개는 원천 영문 표기다.

| 범위 | 변경 전 브라우저 | 변경 후 브라우저·SSR |
| --- | ---: | ---: |
| 최신 세션 고유 종목 | 11 / 41 | 41 / 41 |
| 전체 고유 종목 | 30 / 268 | 260 / 268 |
| 시가총액 행 | 574 / 620 | 620 / 620 |
| 상승률 행 | 1 / 50 | 48 / 50 |
| 하락률 행 | 3 / 50 | 47 / 50 |
| 거래대금 행 | 25 / 50 | 50 / 50 |
| 공매도 행 | 292 / 615 | 607 / 615 |
| 수급 집중도 행 | 52 / 64 | 64 / 64 |

변경 전 SSR은 고유 종목 28개를 영문명으로 표시했고 수급 집중도는 HTML에 없었다. 변경 후 해당 날짜에 원천 수급 집중도 데이터가 있을 때 영문 SSR에도 표시한다.

### 예외 및 미확보 종목

- 우선주 미확보 8개는 001527 동양2우B, 004545 깨끗한나라우, 014825 동원시스템즈우, 014915 성문전자우, 019175 신풍제약우, 097955 CJ제일제당 우, 36328K 티와이홀딩스우, 37550L DL이앤씨2우(전환). 005935 삼성전자우는 종전에 확인한 표기를 유지한다. 보통주의 법인명을 다른 증권에 상속하지 않는다.
- 리츠는 종목 자체의 DART 고유번호를 사용한다. 이 집계에서 0030R0 대신밸류리츠, 330590 롯데리츠, 357250 미래에셋맵스리츠, 448730 삼성FN리츠를 확인했다.
- 등락률·거래대금 원천의 주식 순위는 ETF·ETN을 제외한다. 집계의 나머지 행에도 ETF·ETN은 식별되지 않았다. 해당 증권이 등장하면 원천 영문명 또는 종목코드를 사용한다. 운용사의 법인명을 펀드 이름으로 사용하지 않는다.
- 381970은 현재 이름 KG모빌리티플랫폼만 공식 현 표기와 연결한다. 이전 케이카 기록에 현 영문명을 소급하지 않는다. 이번 집계에 상장폐지로 확인된 행은 없었다. 활성 프로필을 확인할 수 없는 종목은 원천에 이미 들어온 영문명을 보존하거나 종목코드를 표시한다.

## 운영자 새로고침

현재·과거 최종 Market Close 전체와 그날까지 확보된 OpenDART 공시 식별자만 읽기 전용으로 내보낸다. 아래 두 SELECT의 Wrangler JSON 결과 배열을 하나의 파일에 저장한다. D1에 쓰거나 참조용 원본 스냅샷을 리포지토리에 커밋할 필요가 없다.

```sql
SELECT market_date,
       json_extract(payload_json, '$.market_cap_top10') AS cap,
       json_extract(payload_json, '$.short_selling') AS shorts,
       json_extract(payload_json, '$.stock_rankings') AS rankings,
       json_extract(payload_json, '$.market_internals.concentration') AS concentration
FROM market_close_snapshots WHERE status = 'final' ORDER BY market_date;

SELECT stock_code, corp_code, corp_name, corp_cls, max(rcept_dt) AS latest
FROM disclosure_filings WHERE stock_code <> ''
GROUP BY stock_code, corp_code, corp_name, corp_cls;
```

```text
node scripts/build-market-company-data.mjs <read-only-export.json> <profiles.json> <coverage.json> --fetch-profiles
node scripts/stamp-asset-versions.mjs
node scripts/verify.mjs
```

이미 검증한 프로필 JSON을 재사용하는 경우 `--fetch-profiles`를 생략한다. 새로 추가되거나 바뀐 별칭과 미확보 목록을 검토한 후 버전이 지정된 `assets/market-company-data.js`를 배포한다. 갱신 전 처음 등장한 종목은 공시 이름을 실시간 요청하지 않고 원천 영문명 또는 종목코드를 표시한다. 영문 TODAY에는 정적 파일 요청 한 건이 추가된다. 날짜별 SSR에는 파일이 함수 번들에 포함되므로 추가 브라우저 요청이 없다. 국문 사용자에게는 회사명 파일을 내려보내지 않는다.
