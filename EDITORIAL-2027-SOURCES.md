# 2027 공연 편집·연간 안내 (2026-12-26 KST)

## 범위와 확인 방식

- 독립 체크아웃에서 공식 페이지를 열어 서울 공연 공지와 공연장 안내를 비교했다. 아래 값은 그날 확인 범위이며 실시간 판매/잔여석 또는 예매 가능성을 보증하지 않는다.
- 이 작업은 `calendar/content.js` 공연별 실용 안내, `tools/*` 생성기, 소개/검증 문구, 연간 요약 UI의 원본만 변경한다. 공연 데이터/앨리어스/업데이트/페이지 승인 기록에는 손대지 않는다. 셰본 가이드는 해당 공개 이벤트 ID가 통합되어야 노출된다.
- AI 보조 검색·비교·요약·작성과 운영 책임을 구분한다. 출처와 확인일을 표시하며, 모든 항목을 운영자가 개별 수동 검수했다고 주장하지 않는다.

## 새 공연별 안내의 확인 출처

|공연|공식 확인 내용|공식 출처|
|---|---|---|
|미나미 3/27·28|18시 시작, 두 권종 11만원, 회차별 최대 2매, 관람 연령·촬영/녹음/방송 금지. 공연장 예정 시간 90분(3/27 상세), 서울 입장/발권 시각 미확인.|[YES24 18942](https://m.ticket.yes24.com/Notice/18942?order=1&type=1), [아티스트 투어](https://www.373official.com/posts/59243766/), [라이브홀 2228](https://yes24livehall.com/ko/show/detail.php?P=2&id=2228&perform_date=20270327&search_obj=&search_str=&type=1)|
|코레사와 2/27|16시 로비 개방, 17:30 입장, 18시 공연. VIP 11만원, 일반 9.9만원. VIP 물판 우선, 우선 입장, 사인 포스터 전달 특전. 별도 VIP 집합 시각 미확인.|[아티스트 공식 live](https://www.koresawa.jp/live.html), [원더로크홀 공식 시설](https://www.wanderlochhall.com/index)|
|Toshiki Soejima 1/23|18시, 예정 90분, 미취학 아동 불가, 현장 음반 구매자 사인회, 2층 1·2열 제한 시야 할인, 휠체어석 고객센터. 할인액·사인회 종료·실시간 판매 미확인.|[NOL 26016824](https://nol.yanolja.com/ticket/products/26016824), [마포문화재단 공연](https://www.mfac.or.kr/performance/whole_view.jsp?page=1&pk_seq=2745&sc_b_category=17&sc_b_code=BOARD_1207683401), [공식 교통](https://www.mfac.or.kr/foundation/facility_7.jsp)|
|Chevon × THORNAPPLE 2/20|셰본 공연에 쏜애플 게스트, 18시, 예정 120분, 9.9만원, 1인 최대 2매, 촬영·녹음·방송 불가, 초등학생 이상.|[YES24 18943](https://m.ticket.yes24.com/Notice/18943), [라이브홀 2230](https://yes24livehall.com/ko/show/detail.php?P=1&id=2230&perform_date=20270220&search_obj=&search_str=&type=1)|

YES24 LIVE HALL 교통·보관 안내는 [공식 시설·교통](https://yes24livehall.com/ko/guide/index.php), [공식 FAQ](https://yes24livehall.com/ko/guide/faq.php)에서 확인했다. 공용 보관함과 당일 실제 가능 수량, 주최사 규정은 구분한다. 신촌 YES24 WANDERLOCH HALL의 영문 이름을 기존 장소 가이드 매칭에 추가했다.

## 연간 일정 페이지

`node tools/generate-seo-pages.js` 실행 시 기존 데이터를 읽어 `calendar/reports/2027-jpop-calendar.html` 1개 페이지를 함께 갱신한다. `node tools/build-site.js`는 기존 방식으로 결과물을 패키징한다. 홈의 다른 기능 목록에서 연결한다. 공식 확인 개최만 포함하고 취소·연기·예매 정보 충돌 개최, 미검증 후보를 제외한다. 중복 ID 제외, 날짜·시간 순서, 월별 회차/아티스트 수와 같은 날짜 다중 공연을 계산한다. 데이터 기준일은 각 공연 공식 확인일과 구분한다. 회차 상세과 기존 아티스트 페이지로 안내한다. 빈 월은 미수록/미발표 가능성을 명시한다. 월별 별도 페이지를 만들지 않는다.

기존 콘텐츠 검수 게이트를 바꾸지 않으며 새 연간 일정은 **noindex,follow / 광고 없음** 상태로 시작한다. 별도 검토·승인 없이는 사이트맵이나 광고에 포함하지 않는다.
