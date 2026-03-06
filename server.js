import express from 'express';
import YahooFinance from 'yahoo-finance2';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const yahooFinance = new YahooFinance();
const app = express();
const PORT = 3000;

app.use(express.static(path.join(__dirname, 'public')));

// 한글 종목명 → 영문 매핑 (주요 종목)
const KR_STOCK_MAP = {
  '삼성전자': 'Samsung Electronics',
  '삼성': 'Samsung',
  '삼성바이오로직스': 'Samsung Biologics',
  '삼성SDI': 'Samsung SDI',
  '삼성물산': 'Samsung C&T',
  '삼성생명': 'Samsung Life',
  'SK하이닉스': 'SK Hynix',
  'SK': 'SK',
  'SK이노베이션': 'SK Innovation',
  'SK텔레콤': 'SK Telecom',
  'LG에너지솔루션': 'LG Energy Solution',
  'LG화학': 'LG Chem',
  'LG전자': 'LG Electronics',
  'LG': 'LG',
  '현대차': 'Hyundai Motor',
  '현대자동차': 'Hyundai Motor',
  '현대모비스': 'Hyundai Mobis',
  '기아': 'Kia',
  '기아차': 'Kia',
  '네이버': 'Naver',
  '카카오': 'Kakao',
  '카카오뱅크': 'KakaoBank',
  '카카오페이': 'KakaoPay',
  '셀트리온': 'Celltrion',
  'POSCO': 'POSCO',
  '포스코': 'POSCO Holdings',
  'KB금융': 'KB Financial',
  '신한지주': 'Shinhan Financial',
  '하나금융': 'Hana Financial',
  '우리금융': 'Woori Financial',
  'NH투자증권': 'NH Investment',
  '한국전력': 'KEPCO',
  '한전': 'KEPCO',
  'KT': 'KT Corp',
  'KT&G': 'KT&G',
  '아모레퍼시픽': 'Amorepacific',
  '엔씨소프트': 'NCSoft',
  '크래프톤': 'Krafton',
  '두산에너빌리티': 'Doosan Enerbility',
  '한화에어로스페이스': 'Hanwha Aerospace',
  '한화': 'Hanwha',
  '한화오션': 'Hanwha Ocean',
  'HD현대': 'HD Hyundai',
  '에코프로': 'Ecopro',
  '에코프로비엠': 'Ecopro BM',
  '포스코퓨처엠': 'POSCO Future M',
  '두산밥캣': 'Doosan Bobcat',
  '대한항공': 'Korean Air',
  '롯데케미칼': 'Lotte Chemical',
  '현대건설': 'Hyundai E&C',
  '미래에셋증권': 'Mirae Asset',
  'CJ제일제당': 'CJ CheilJedang',
  'CJ': 'CJ',
  '넷마블': 'Netmarble',
  '펄어비스': 'Pearl Abyss',
  '하이브': 'HYBE',
  'JYP': 'JYP Entertainment',
  'SM': 'SM Entertainment',
  'YG': 'YG Entertainment',
  '쿠팡': 'Coupang',
  '토스': 'Viva Republica',
};

// 한글 포함 여부 확인
function containsKorean(text) {
  return /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text);
}

// 검색어 변환: 한글이면 매핑 테이블에서 찾거나, 그대로 시도 후 실패시 음역
function translateQuery(q) {
  const trimmed = q.trim();
  // 정확히 매핑 테이블에 있으면 바로 반환
  if (KR_STOCK_MAP[trimmed]) return KR_STOCK_MAP[trimmed];
  // 부분 매치 시도
  for (const [kr, en] of Object.entries(KR_STOCK_MAP)) {
    if (kr.includes(trimmed) || trimmed.includes(kr)) return en;
  }
  return trimmed;
}

// Search for stock tickers
app.get('/api/search', async (req, res) => {
  try {
    const { q } = req.query;
    if (!q) return res.json([]);

    let query = q.trim();
    const isKorean = containsKorean(query);

    // 한글이면 영문으로 변환 시도
    if (isKorean) {
      query = translateQuery(query);
    }

    let results;
    try {
      results = await yahooFinance.search(query, { newsCount: 0 });
    } catch (searchErr) {
      // 검색 실패시 빈 배열 반환
      console.error('Search failed for:', query, searchErr.message);
      return res.json([]);
    }

    const quotes = (results.quotes || [])
      .filter(item => item.quoteType === 'EQUITY')
      .slice(0, 10)
      .map(item => ({
        symbol: item.symbol,
        name: item.longname || item.shortname || item.symbol,
        exchange: item.exchDisp || item.exchange,
      }));
    res.json(quotes);
  } catch (err) {
    console.error('Search error:', err.message);
    res.json([]);
  }
});

// Get detailed stock info
app.get('/api/stock/:symbol', async (req, res) => {
  try {
    const { symbol } = req.params;

    const period1 = new Date();
    period1.setFullYear(period1.getFullYear() - 5);

    const [quote, summary, incomeTS, balanceTS] = await Promise.all([
      yahooFinance.quote(symbol),
      yahooFinance.quoteSummary(symbol, {
        modules: [
          'summaryProfile',
          'financialData',
          'defaultKeyStatistics',
          'earningsTrend',
          'recommendationTrend',
        ],
      }).catch(() => ({})),
      yahooFinance.fundamentalsTimeSeries(symbol, {
        period1,
        type: 'annual',
        module: 'financials',
      }).catch(() => []),
      yahooFinance.fundamentalsTimeSeries(symbol, {
        period1,
        type: 'annual',
        module: 'balance-sheet',
      }).catch(() => []),
    ]);

    const financialData = summary.financialData || {};
    const keyStats = summary.defaultKeyStatistics || {};
    const profile = summary.summaryProfile || {};
    const earningsTrend = summary.earningsTrend?.trend || [];
    const recommendation = summary.recommendationTrend?.trend || [];

    const incomeData = (incomeTS || []).map(stmt => ({
      date: stmt.date,
      totalRevenue: stmt.totalRevenue,
      operatingIncome: stmt.operatingIncome,
      netIncome: stmt.netIncome,
      grossProfit: stmt.grossProfit,
      ebit: stmt.EBIT,
    }));

    const balanceData = (balanceTS || []).map(stmt => ({
      date: stmt.date,
      totalAssets: stmt.totalAssets,
      totalLiab: stmt.totalLiabilitiesNetMinorityInterest,
      totalStockholderEquity: stmt.stockholdersEquity,
      cash: stmt.cashAndCashEquivalents,
      totalCurrentAssets: stmt.currentAssets,
      totalCurrentLiabilities: stmt.currentLiabilities,
    }));

    // 시장 상태에 따라 최신 가격 결정
    const marketState = quote.marketState; // PRE, REGULAR, POST, POSTPOST, CLOSED
    let livePrice = quote.regularMarketPrice;
    let liveChange, liveChangePercent, priceLabel;

    if ((marketState === 'PRE' || marketState === 'PREPRE') && quote.preMarketPrice) {
      livePrice = quote.preMarketPrice;
      liveChange = quote.preMarketChange;
      liveChangePercent = quote.preMarketChangePercent;
      priceLabel = '프리마켓';
    } else if ((marketState === 'POST' || marketState === 'POSTPOST') && quote.postMarketPrice) {
      livePrice = quote.postMarketPrice;
      liveChange = quote.postMarketChange;
      liveChangePercent = quote.postMarketChangePercent;
      priceLabel = '애프터마켓';
    } else {
      liveChange = quote.regularMarketChange;
      liveChangePercent = quote.regularMarketChangePercent;
      priceLabel = '정규장';
    }

    const result = {
      symbol: quote.symbol,
      name: quote.longName || quote.shortName,
      exchange: quote.fullExchangeName,
      currency: quote.currency,
      sector: profile.sector,
      industry: profile.industry,

      price: livePrice,
      regularMarketPrice: quote.regularMarketPrice,
      previousClose: quote.regularMarketPreviousClose,
      change: liveChange,
      changePercent: liveChangePercent,
      marketState,
      priceLabel,
      dayHigh: quote.regularMarketDayHigh,
      dayLow: quote.regularMarketDayLow,
      open: quote.regularMarketOpen,
      volume: quote.regularMarketVolume,
      avgVolume: quote.averageDailyVolume3Month,
      marketCap: quote.marketCap,
      fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: quote.fiftyTwoWeekLow,

      trailingPE: quote.trailingPE,
      forwardPE: quote.forwardPE,
      priceToBook: keyStats.priceToBook,
      enterpriseValue: keyStats.enterpriseValue,
      evToRevenue: keyStats.enterpriseToRevenue,
      evToEbitda: keyStats.enterpriseToEbitda,
      pegRatio: keyStats.pegRatio,

      profitMargin: financialData.profitMargins,
      operatingMargin: financialData.operatingMargins,
      grossMargin: financialData.grossMargins,
      returnOnEquity: financialData.returnOnEquity,
      returnOnAssets: financialData.returnOnAssets,

      currentRatio: financialData.currentRatio,
      debtToEquity: financialData.debtToEquity,
      totalDebt: financialData.totalDebt,
      totalCash: financialData.totalCash,
      freeCashflow: financialData.freeCashflow,
      operatingCashflow: financialData.operatingCashflow,

      revenueGrowth: financialData.revenueGrowth,
      earningsGrowth: financialData.earningsGrowth,
      earningsQuarterlyGrowth: keyStats.earningsQuarterlyGrowth,

      dividendYield: quote.dividendYield,
      dividendRate: quote.dividendRate,
      trailingAnnualDividendYield: quote.trailingAnnualDividendYield,
      payoutRatio: keyStats.payoutRatio,

      trailingEps: quote.trailingEps,
      forwardEps: quote.forwardEps,
      bookValue: keyStats.bookValue,

      totalRevenue: financialData.totalRevenue,
      revenuePerShare: financialData.revenuePerShare,

      targetHighPrice: financialData.targetHighPrice,
      targetLowPrice: financialData.targetLowPrice,
      targetMeanPrice: financialData.targetMeanPrice,
      targetMedianPrice: financialData.targetMedianPrice,
      numberOfAnalystOpinions: financialData.numberOfAnalystOpinions,
      recommendationKey: financialData.recommendationKey,

      incomeHistory: incomeData,
      balanceHistory: balanceData,

      earningsTrend: earningsTrend.map(t => ({
        period: t.period,
        growth: t.growth,
      })),

      recommendations: recommendation.map(r => ({
        period: r.period,
        strongBuy: r.strongBuy,
        buy: r.buy,
        hold: r.hold,
        sell: r.sell,
        strongSell: r.strongSell,
      })),
    };

    res.json(result);
  } catch (err) {
    console.error('Stock info error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Stock Search running at http://localhost:${PORT}`);
});
