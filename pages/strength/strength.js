const app = getApp();

Page({
  data: {
    displayValue: '',           // 输入框显示的值
    stockCode: '',              // 实际选择的股票代码
    stockName: '',              // 实际选择的股票名称
    stockSuggestions: [],       // 股票建议列表
    searchTimer: null,          // 搜索延时ID
    isLoading: false,           // 加载状态
    showResult: false,          // 是否显示分析结果
    strengthAnalysisData: null, // RPS分析结果数据

    // 分析周期选择
    rpsPeriods: [],             // RPS分析周期选项
    selectedPeriod: '',         // 选择的周期显示文本
    selectedPeriodIndex: 0,     // 选择的周期索引
    selectedPeriodValue: '',    // 选择的周期值（数据库字段）

    // 当前RPS数据（区域1）
    stockRpsData: {             // 股票RPS数据
      rpsScore: '--',
      rankPosition: '--',
      rpsValue: 0,
      scoreClass: ''
    },
    industryRpsData: {          // 行业RPS数据
      industryName: '',
      rpsScore: '--',
      rankPosition: '--',
      rpsValue: 0,
      scoreClass: ''
    },
    industryRankInfo: {         // 行业内排名信息
      rankText: '--',
      industryRank: 0,
      totalStocks: 0
    },

    // 历史数据（区域2）
    klineData: [],              // K线历史数据
    rpsHistoryData: [],         // RPS历史趋势数据
    industryRpsHistoryData: [], // 行业RPS历史趋势数据

    // 本地缓存相关
    allStocks: [],              // 所有股票数据（本地缓存）
    stocksLoaded: false         // 股票数据是否已加载
  },

  onLoad: function() {
    console.log('股票强度分析页面');
    this.loadAllStocks();       // 加载所有股票数据到本地
    this.initRPSPeriods();
    // 页面加载时绘制空白图表框架
    setTimeout(() => {
      this.drawEmptyCharts();
    }, 500);
  },

  // 加载所有股票数据到本地缓存
  loadAllStocks: function() {
    // 先尝试从本地存储读取
    const cachedStocks = wx.getStorageSync('all_stocks_cache');
    const cacheTime = wx.getStorageSync('all_stocks_cache_time');
    const now = Date.now();

    // 如果缓存存在且未过期（24小时内），直接使用缓存
    if (cachedStocks && cacheTime && (now - cacheTime < 24 * 60 * 60 * 1000)) {
      console.log('使用本地缓存的股票数据，共' + cachedStocks.length + '条');
      this.setData({
        allStocks: cachedStocks,
        stocksLoaded: true
      });
      return;
    }

    // 缓存不存在或已过期，从服务器获取
    console.log('从服务器加载股票数据...');
    wx.request({
      url: `${app.globalData.apiUrl}/all_stocks`,
      method: 'GET',
      success: (res) => {
        if (res.data.success && res.data.data) {
          const stocks = res.data.data;
          console.log('成功加载' + stocks.length + '条股票数据');

          // 保存到内存
          this.setData({
            allStocks: stocks,
            stocksLoaded: true
          });

          // 保存到本地存储
          try {
            wx.setStorageSync('all_stocks_cache', stocks);
            wx.setStorageSync('all_stocks_cache_time', now);
            console.log('股票数据已缓存到本地存储');
          } catch (e) {
            console.error('缓存股票数据失败:', e);
          }
        } else {
          console.error('获取股票数据失败:', res.data.message);
        }
      },
      fail: (error) => {
        console.error('加载股票数据失败:', error);
        // 失败时尝试使用过期的缓存
        if (cachedStocks) {
          console.log('使用过期缓存数据，共' + cachedStocks.length + '条');
          this.setData({
            allStocks: cachedStocks,
            stocksLoaded: true
          });
        }
      }
    });
  },

  // 初始化RPS分析周期选项
  initRPSPeriods: function() {
    const periods = [
      { value: 'rps_5', display: '5日RPS', field: 'rps_5' },
      { value: 'rps_10', display: '10日RPS', field: 'rps_10' },
      { value: 'rps_24', display: '24日RPS (月线)', field: 'rps_24' },
      { value: 'rps_40', display: '40日RPS', field: 'rps_40' },
      { value: 'rps_60', display: '60日RPS (季线)', field: 'rps_60' },
      { value: 'rps_120', display: '120日RPS (半年线)', field: 'rps_120' },
      { value: 'rps_240', display: '240日RPS (年线)', field: 'rps_240' },
      { value: 'rps_composite', display: 'RPS综合加权', field: 'rps_composite' }
    ];

    this.setData({
      rpsPeriods: periods,
      selectedPeriod: periods[5].display, // 默认选择120日RPS
      selectedPeriodIndex: 5,
      selectedPeriodValue: periods[5].field
    });
  },

  // 周期选择变更
  onPeriodChange: function(e) {
    const index = e.detail.value;
    const period = this.data.rpsPeriods[index];
    this.setData({
      selectedPeriodIndex: index,
      selectedPeriod: period.display,
      selectedPeriodValue: period.field
    });
  },

  // 股票代码输入处理
  onStockCodeInput: function(e) {
    const input = e.detail.value.trim();
    this.setData({
      displayValue: input,  // 更新显示值
      stockCode: input,     // 暂时也设为输入值，选择时会被覆盖
      stockName: ''         // 清空股票名称
    });

    // 清除之前的定时器
    if (this.data.searchTimer) {
      clearTimeout(this.data.searchTimer);
    }

    // 如果输入为空，清空建议
    if (!input) {
      this.setData({
        stockSuggestions: []
      });
      return;
    }

    // 设置新的定时器，延迟搜索（100ms，本地搜索可以更快）
    this.setData({
      searchTimer: setTimeout(() => {
        this.searchStocksLocal(input);
      }, 100)
    });
  },

  // 本地搜索股票（不再请求服务器）
  searchStocksLocal: function(keyword) {
    // 如果数据还未加载完成，等待一下
    if (!this.data.stocksLoaded) {
      console.log('股票数据加载中，稍后重试...');
      setTimeout(() => {
        this.searchStocksLocal(keyword);
      }, 200);
      return;
    }

    const keywordUpper = keyword.toUpperCase();
    const keywordLower = keyword.toLowerCase();
    const allStocks = this.data.allStocks;

    // 本地筛选逻辑
    const results = allStocks.filter(stock => {
      // 1. 股票代码匹配（数字开头）
      if (stock.stock_code.startsWith(keywordUpper)) {
        return true;
      }

      // 2. 股票名称匹配（中文）
      if (stock.stock_name.includes(keyword)) {
        return true;
      }

      // 3. 拼音首字母匹配（字母）
      if (stock.pinyin_initials && stock.pinyin_initials.startsWith(keywordLower)) {
        return true;
      }

      // 4. 全拼匹配
      if (stock.pinyin_full && stock.pinyin_full.includes(keywordLower)) {
        return true;
      }

      return false;
    }).slice(0, 20);  // 限制返回20条结果

    console.log(`本地搜索"${keyword}"，找到${results.length}条结果`);

    this.setData({
      stockSuggestions: results
    });
  },

  // 选择股票
  selectStock: function(e) {
    const { code, name } = e.currentTarget.dataset;
    this.setData({
      stockCode: code,      // 实际发送到后端的代码
      stockName: name,      // 股票名称
      displayValue: name,   // 输入框中显示的值（股票名称）
      stockSuggestions: []  // 清空建议列表
    });
  },

  // 查询股票强度分析
  queryStrength: function() {
    if (!this.data.stockCode) {
      wx.showToast({
        title: '请选择股票',
        icon: 'none'
      });
      return;
    }

    if (!this.data.selectedPeriodValue) {
      wx.showToast({
        title: '请选择分析周期',
        icon: 'none'
      });
      return;
    }

    if (this.data.isLoading) {
      return;
    }

    console.log('查询股票强度分析:', this.data.stockCode, '周期:', this.data.selectedPeriodValue);

    this.setData({
      isLoading: true
    });

    wx.showLoading({
      title: 'RPS分析中...'
    });

    // 推断市场
    let market = 'SZ';
    if (this.data.stockCode.startsWith('60') || this.data.stockCode.startsWith('68') || this.data.stockCode.startsWith('51')) {
      market = 'SH';
    }

    // 调用RPS分析API接口
    wx.request({
      url: `${app.globalData.apiUrl}/rps_analysis`,
      method: 'POST',
      data: {
        stock_code: this.data.stockCode,
        market: market,
        period: this.data.selectedPeriodValue  // 传递选择的周期
      },
      success: (res) => {
        console.log('=== RPS分析API响应 ===');
        console.log('状态码:', res.statusCode);
        console.log('完整响应:', JSON.stringify(res.data, null, 2));

        if (res.data && res.data.success) {
          const analysisData = res.data.data;
          console.log('分析数据:', analysisData);

          // 处理和格式化RPS分析结果
          this.processRPSAnalysisData(analysisData);

          // 显示分析成功提示
          wx.showToast({
            title: 'RPS分析完成',
            icon: 'success',
            duration: 1500
          });

        } else {
          console.error('API返回失败:', res.data);
          wx.showToast({
            title: res.data?.message || 'RPS分析失败',
            icon: 'none',
            duration: 2000
          });
        }
      },
      fail: (err) => {
        console.error('=== RPS分析请求失败 ===');
        console.error('错误详情:', err);
        console.error('请求URL:', `${app.globalData.apiUrl}/rps_analysis`);
        wx.showToast({
          title: '网络请求失败: ' + (err.errMsg || '未知错误'),
          icon: 'none',
          duration: 3000
        });
      },
      complete: () => {
        wx.hideLoading();
        this.setData({
          isLoading: false
        });
      }
    });
  },

  // 处理RPS分析数据
  processRPSAnalysisData: function(data) {
    console.log('=== 开始处理RPS分析数据 ===');
    console.log('原始数据:', data);

    const stockInfo = data.stock_info || {};
    const currentRps = data.current_rps || {};
    const industryInfo = data.industry_info || {};
    const industryRankInfo = data.industry_rank_info || {};
    const klineHistory = data.kline_history || [];
    const rpsHistory = data.rps_history || [];
    const industryRpsHistory = data.industry_rps_history || [];

    // 处理股票RPS数据（区域1）
    const stockRpsData = {
      rpsScore: currentRps.rps_score ? currentRps.rps_score.toFixed(2) : '--',
      rankPosition: currentRps.rank_position || '--',
      rpsValue: currentRps.rps_value !== null && currentRps.rps_value !== undefined
        ? currentRps.rps_value.toFixed(2)
        : '--',  // 综合评分时显示'--'
      scoreClass: this.getRpsScoreClass(currentRps.rps_score || 0)
    };

    // 处理行业RPS数据（区域1）
    // 处理成分股数量<5的行业排名：按成分股数量从大到小排在最后
    let rankPositionText = '--';
    if (industryInfo.rank_position && industryInfo.total_industries) {
      // 有正常排名
      rankPositionText = `${industryInfo.rank_position}/${industryInfo.total_industries}`;
    } else if (industryInfo.constituent_count && industryInfo.total_industries) {
      // 成分股<5，没有排名，按成分股数量倒序排列
      const constituentCount = industryInfo.constituent_count;
      if (constituentCount < 5) {
        // 排名 = 总行业数 - (成分股数量 - 1)
        // 例如：1只成分股排最后，2只成分股排倒数第二
        const estimatedRank = industryInfo.total_industries - (constituentCount - 1);
        rankPositionText = `${estimatedRank}/${industryInfo.total_industries}`;
      }
    }

    const industryRpsData = {
      industryName: industryInfo.industry_name || '',
      rpsScore: industryInfo.rps_score ? industryInfo.rps_score.toFixed(2) : '--',
      rankPosition: rankPositionText,
      rpsValue: industryInfo.rps_value !== null && industryInfo.rps_value !== undefined
        ? industryInfo.rps_value.toFixed(2)
        : '--',  // 综合评分时显示'--'
      scoreClass: this.getRpsScoreClass(industryInfo.rps_score || 0)
    };

    // 处理行业内排名信息（区域1）
    const industryRankData = {
      rankText: industryRankInfo.industry_rank && industryRankInfo.total_industry_stocks
        ? `${industryRankInfo.industry_rank}/${industryRankInfo.total_industry_stocks}`
        : '--',
      industryRank: industryRankInfo.industry_rank || 0,
      totalStocks: industryRankInfo.total_industry_stocks || 0
    };

    // 更新页面数据
    this.setData({
      strengthAnalysisData: data,
      showResult: true,
      stockName: stockInfo.stock_name || this.data.stockName,
      stockRpsData: stockRpsData,
      industryRpsData: industryRpsData,
      industryRankInfo: industryRankData,
      klineData: klineHistory,
      rpsHistoryData: rpsHistory,
      industryRpsHistoryData: industryRpsHistory
    });

    console.log('处理后的股票RPS数据:', stockRpsData);
    console.log('处理后的行业RPS数据:', industryRpsData);
    console.log('K线数据条数:', klineHistory.length);
    console.log('RPS历史数据条数:', rpsHistory.length);
    console.log('行业RPS历史数据条数:', industryRpsHistory.length);

    // 绘制图表
    this.drawAllCharts();
  },

  // 根据RPS评分获取样式类名
  getRpsScoreClass: function(score) {
    if (score >= 80) {
      return 'score-high';  // 高分：80+
    } else if (score >= 60) {
      return 'score-medium';  // 中分：60-80
    } else {
      return 'score-low';  // 低分：<60
    }
  },

  // 绘制所有图表
  drawAllCharts: function() {
    if (this.data.klineData.length > 0) {
      this.drawKlineChart();
    }
    if (this.data.rpsHistoryData.length > 0) {
      this.drawRpsChart();
    }
    if (this.data.industryRpsHistoryData.length > 0) {
      this.drawIndustryRpsChart();
    }
  },

  // 绘制K线图（美国K线：绿涨红跌，只显示收盘/最高/最低价）
  drawKlineChart: function() {
    let klineData = this.data.klineData;
    if (!klineData || klineData.length === 0) {
      return;
    }

    // 根据选择的周期截取对应数量的K线
    // 从字段名提取周期数字，如 'rps_120' -> 120
    let periodNum = 120; // 默认120
    if (this.data.selectedPeriodValue && this.data.selectedPeriodValue !== 'rps_composite') {
      try {
        periodNum = parseInt(this.data.selectedPeriodValue.replace('rps_', ''));
      } catch (e) {
        periodNum = 120;
      }
    }

    // 显示周期+1个交易日：T-periodNum到T（包含两端）
    // 例如：120日RPS需要显示121个交易日的K线
    const displayDays = periodNum + 1;
    const displayData = klineData.length > displayDays
      ? klineData.slice(klineData.length - displayDays)
      : klineData;

    console.log(`绘制K线图：周期=${periodNum}，显示天数=${displayDays}，实际K线数=${displayData.length}`);

    // 固定canvas宽度，横轴显示周期数（如120天）
    const ctx = wx.createCanvasContext('klineChart');
    const canvasWidth = 350;
    const canvasHeight = 200;
    const paddingLeft = 35;   // 左边距，留空间显示价格标签
    const paddingRight = 5;   // 右边距减小
    const paddingTop = 40;    // 上边距保持不变
    const paddingBottom = 40; // 下边距保持不变
    const chartWidth = canvasWidth - paddingLeft - paddingRight;
    const chartHeight = canvasHeight - paddingTop - paddingBottom;

    // 计算每根K线的宽度：根据显示天数均分横轴
    // 显示天数 = 周期数 + 1（包含T-periodNum到T两端）
    const unitWidth = chartWidth / displayDays;
    const barGap = Math.min(0.5, unitWidth * 0.1);  // 间隔最多0.5px
    const barWidth = unitWidth - barGap;  // K线宽度 = 位置宽度 - 间隔

    // 找出价格范围
    const prices = [];
    displayData.forEach(item => {
      if (item.high_price) prices.push(item.high_price);
      if (item.low_price) prices.push(item.low_price);
      if (item.close_price) prices.push(item.close_price);
    });
    const maxPrice = Math.max(...prices);
    const minPrice = Math.min(...prices);
    const priceRange = maxPrice - minPrice || 1;

    // 绘制坐标轴（完整方框）
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // 左纵轴
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, canvasHeight - paddingBottom);
    // 底横轴
    ctx.moveTo(paddingLeft, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    // 右纵轴
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, paddingTop);
    // 顶横轴
    ctx.moveTo(canvasWidth - paddingRight, paddingTop);
    ctx.lineTo(paddingLeft, paddingTop);
    ctx.stroke();

    // 绘制Y轴价格标签
    ctx.setFillStyle('#666');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');  // 右对齐，数字靠近Y轴
    for (let i = 0; i <= 4; i++) {
      const price = minPrice + (priceRange * i / 4);
      const y = canvasHeight - paddingBottom - (i / 4) * chartHeight;
      ctx.fillText(price.toFixed(2), paddingLeft - 3, y + 3);  // 显示在Y轴左侧
    }
    ctx.setTextAlign('left');  // 恢复默认对齐方式

    // 绘制K线（美国标准：绿涨红跌）
    // 数据从右侧开始画，最新数据在最右边
    const startIndex = displayDays - displayData.length; // 左侧留空的位置数
    displayData.forEach((item, index) => {
      const x = paddingLeft + (startIndex + index) * unitWidth;
      const closePrice = item.close_price || 0;
      const highPrice = item.high_price || closePrice;
      const lowPrice = item.low_price || closePrice;
      const openPrice = item.open_price || closePrice;

      // 判断涨跌：收盘价 > 开盘价 = 涨（绿色），否则跌（红色）
      const isRising = closePrice >= openPrice;
      const color = isRising ? '#00AA00' : '#FF0000';

      // 计算Y坐标
      const highY = canvasHeight - paddingBottom - ((highPrice - minPrice) / priceRange) * chartHeight;
      const lowY = canvasHeight - paddingBottom - ((lowPrice - minPrice) / priceRange) * chartHeight;
      const closeY = canvasHeight - paddingBottom - ((closePrice - minPrice) / priceRange) * chartHeight;

      // 绘制影线（最高到最低的竖线）
      ctx.setStrokeStyle(color);
      ctx.setLineWidth(1);
      ctx.beginPath();
      ctx.moveTo(x + barWidth / 2, highY);
      ctx.lineTo(x + barWidth / 2, lowY);
      ctx.stroke();

      // 绘制收盘价标记：竖线右边的小横线
      const tickLength = Math.max(2, barWidth / 2);
      ctx.setStrokeStyle(color);
      ctx.setLineWidth(1.5);
      ctx.beginPath();
      ctx.moveTo(x + barWidth / 2, closeY);
      ctx.lineTo(x + barWidth / 2 + tickLength, closeY);
      ctx.stroke();
    });

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(14);
    ctx.fillText(`股票K线走势 (${periodNum}日)`, 10, 20);

    ctx.draw();
  },

  // 绘制股票RPS趋势图
  drawRpsChart: function() {
    let rpsData = this.data.rpsHistoryData;
    if (!rpsData || rpsData.length === 0) {
      return;
    }

    // 根据选择的周期截取对应数量的数据点，与K线图对齐
    let periodNum = 120;
    if (this.data.selectedPeriodValue && this.data.selectedPeriodValue !== 'rps_composite') {
      try {
        periodNum = parseInt(this.data.selectedPeriodValue.replace('rps_', ''));
      } catch (e) {
        periodNum = 120;
      }
    }

    // 显示周期+1个交易日：T-periodNum到T（包含两端）
    const displayDays = periodNum + 1;
    const displayData = rpsData.length > displayDays
      ? rpsData.slice(rpsData.length - displayDays)
      : rpsData;

    // 固定canvas宽度，横轴显示周期数
    const ctx = wx.createCanvasContext('rpsChart');
    const canvasWidth = 350;
    const canvasHeight = 100;
    const paddingLeft = 35;   // 左边距，留空间显示RPS标签
    const paddingRight = 5;   // 右边距减小
    const topMargin = 15;     // 顶部留空间显示最大值
    const bottomMargin = 15;  // 底部留空间显示横轴
    const chartWidth = canvasWidth - paddingLeft - paddingRight;
    const chartHeight = canvasHeight - topMargin - bottomMargin;

    // 计算每个数据点的间隔：根据显示天数均分横轴
    const unitWidth = chartWidth / displayDays;

    // 找出RPS评分范围
    const scores = displayData.map(item => item.rps_score || 0);
    const maxScore = Math.max(...scores, 100);
    const minScore = Math.min(...scores, 0);
    const scoreRange = maxScore - minScore || 1;

    // 绘制坐标轴（完整方框）
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // 左纵轴
    ctx.moveTo(paddingLeft, topMargin);
    ctx.lineTo(paddingLeft, canvasHeight - bottomMargin);
    // 底横轴
    ctx.moveTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    // 右纵轴
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, topMargin);
    // 顶横轴
    ctx.moveTo(canvasWidth - paddingRight, topMargin);
    ctx.lineTo(paddingLeft, topMargin);
    ctx.stroke();

    // 绘制Y轴标签（RPS评分）- 包括顶部最大值
    ctx.setFillStyle('#666');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    for (let i = 0; i <= 2; i++) {
      const score = minScore + (scoreRange * i / 2);
      const y = canvasHeight - bottomMargin - (i / 2) * chartHeight;
      ctx.fillText(score.toFixed(0), paddingLeft - 3, y + 3);
    }
    ctx.setTextAlign('left');

    // 绘制图表标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(11);
    ctx.fillText('股票RPS趋势', paddingLeft + 5, topMargin - 3);

    // 绘制RPS评分趋势线（与K线图X轴对齐）
    if (displayData.length > 1) {
      ctx.setStrokeStyle('#1e88e5');
      ctx.setLineWidth(2);
      ctx.beginPath();

      // 数据从右侧开始画，最新数据在最右边
      const startIndex = displayDays - displayData.length;
      displayData.forEach((item, index) => {
        // 使用与K线图相同的X坐标计算方法
        const x = paddingLeft + (startIndex + index) * unitWidth + unitWidth / 2;
        const y = canvasHeight - bottomMargin - ((item.rps_score - minScore) / scoreRange) * chartHeight;

        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });

      ctx.stroke();

      // 绘制数据点
      ctx.setFillStyle('#1e88e5');
      displayData.forEach((item, index) => {
        const x = paddingLeft + (startIndex + index) * unitWidth + unitWidth / 2;
        const y = canvasHeight - bottomMargin - ((item.rps_score - minScore) / scoreRange) * chartHeight;
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    ctx.draw();
  },

  // 绘制行业RPS趋势图
  drawIndustryRpsChart: function() {
    let industryRpsData = this.data.industryRpsHistoryData;
    if (!industryRpsData || industryRpsData.length === 0) {
      return;
    }

    // 根据选择的周期截取对应数量的数据点，与K线图对齐
    let periodNum = 120;
    if (this.data.selectedPeriodValue && this.data.selectedPeriodValue !== 'rps_composite') {
      try {
        periodNum = parseInt(this.data.selectedPeriodValue.replace('rps_', ''));
      } catch (e) {
        periodNum = 120;
      }
    }

    // 显示周期+1个交易日：T-periodNum到T（包含两端）
    const displayDays = periodNum + 1;
    const displayData = industryRpsData.length > displayDays
      ? industryRpsData.slice(industryRpsData.length - displayDays)
      : industryRpsData;

    // 固定canvas宽度，横轴显示周期数
    const ctx = wx.createCanvasContext('industryRpsChart');
    const canvasWidth = 350;
    const canvasHeight = 100;
    const paddingLeft = 35;   // 左边距，留空间显示RPS标签
    const paddingRight = 5;   // 右边距减小
    const topMargin = 15;     // 顶部留空间显示最大值
    const bottomMargin = 15;  // 底部留空间显示横轴
    const chartWidth = canvasWidth - paddingLeft - paddingRight;
    const chartHeight = canvasHeight - topMargin - bottomMargin;

    // 计算每个数据点的间隔：根据显示天数均分横轴
    const unitWidth = chartWidth / displayDays;

    // 获取行业名称
    const industryName = this.data.industryRpsData.industryName || '未知行业';

    // 找出行业RPS评分范围
    const scores = displayData.map(item => item.rps_score || 0);
    const maxScore = Math.max(...scores, 100);
    const minScore = Math.min(...scores, 0);
    const scoreRange = maxScore - minScore || 1;

    // 绘制坐标轴（完整方框）
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // 左纵轴
    ctx.moveTo(paddingLeft, topMargin);
    ctx.lineTo(paddingLeft, canvasHeight - bottomMargin);
    // 底横轴
    ctx.moveTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    // 右纵轴
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, topMargin);
    // 顶横轴
    ctx.moveTo(canvasWidth - paddingRight, topMargin);
    ctx.lineTo(paddingLeft, topMargin);
    ctx.stroke();

    // 绘制Y轴标签（RPS评分）- 包括顶部最大值
    ctx.setFillStyle('#666');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    for (let i = 0; i <= 2; i++) {
      const score = minScore + (scoreRange * i / 2);
      const y = canvasHeight - bottomMargin - (i / 2) * chartHeight;
      ctx.fillText(score.toFixed(0), paddingLeft - 3, y + 3);
    }
    ctx.setTextAlign('left');

    // 绘制图表标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(11);
    ctx.fillText(`行业RPS趋势（${industryName}）`, paddingLeft + 5, topMargin - 3);

    // 绘制行业RPS趋势线（与K线图X轴对齐）
    if (displayData.length > 1) {
      ctx.setStrokeStyle('#ff9800');
      ctx.setLineWidth(2);
      ctx.beginPath();

      // 数据从右侧开始画，最新数据在最右边
      const startIndex = displayDays - displayData.length;
      displayData.forEach((item, index) => {
        // 使用与K线图相同的X坐标计算方法
        const x = paddingLeft + (startIndex + index) * unitWidth + unitWidth / 2;
        const y = canvasHeight - bottomMargin - ((item.rps_score - minScore) / scoreRange) * chartHeight;

        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });

      ctx.stroke();

      // 绘制数据点
      ctx.setFillStyle('#ff9800');
      displayData.forEach((item, index) => {
        const x = paddingLeft + (startIndex + index) * unitWidth + unitWidth / 2;
        const y = canvasHeight - bottomMargin - ((item.rps_score - minScore) / scoreRange) * chartHeight;
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    ctx.draw();
  },

  // 绘制空白图表框架（页面加载时显示）
  drawEmptyCharts: function() {
    this.drawEmptyKlineChart();
    this.drawEmptyRpsChart();
    this.drawEmptyIndustryRpsChart();
  },

  // 绘制空白K线图框架
  drawEmptyKlineChart: function() {
    const ctx = wx.createCanvasContext('klineChart');
    const canvasWidth = 350;
    const canvasHeight = 200;
    const paddingLeft = 35;
    const paddingRight = 5;
    const paddingTop = 40;
    const paddingBottom = 40;

    // 绘制完整边框
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, canvasHeight - paddingBottom);
    ctx.moveTo(paddingLeft, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, paddingTop);
    ctx.moveTo(canvasWidth - paddingRight, paddingTop);
    ctx.lineTo(paddingLeft, paddingTop);
    ctx.stroke();

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(14);
    ctx.fillText('股票K线走势', 10, 20);

    // 绘制Y轴占位标签
    ctx.setFillStyle('#999');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    for (let i = 0; i <= 4; i++) {
      const y = canvasHeight - paddingBottom - (i / 4) * (canvasHeight - paddingTop - paddingBottom);
      ctx.fillText('--', paddingLeft - 3, y + 3);
    }

    ctx.draw();
  },

  // 绘制空白RPS趋势图框架
  drawEmptyRpsChart: function() {
    const ctx = wx.createCanvasContext('rpsChart');
    const canvasWidth = 350;
    const canvasHeight = 100;
    const paddingLeft = 35;
    const paddingRight = 5;
    const topMargin = 15;
    const bottomMargin = 15;

    // 绘制完整边框
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(paddingLeft, topMargin);
    ctx.lineTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.moveTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, topMargin);
    ctx.moveTo(canvasWidth - paddingRight, topMargin);
    ctx.lineTo(paddingLeft, topMargin);
    ctx.stroke();

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(11);
    ctx.fillText('股票RPS趋势', paddingLeft + 5, topMargin - 3);

    // 绘制Y轴占位标签
    ctx.setFillStyle('#999');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    for (let i = 0; i <= 2; i++) {
      const y = canvasHeight - bottomMargin - (i / 2) * (canvasHeight - topMargin - bottomMargin);
      ctx.fillText('--', paddingLeft - 3, y + 3);
    }

    ctx.draw();
  },

  // 绘制空白行业RPS趋势图框架
  drawEmptyIndustryRpsChart: function() {
    const ctx = wx.createCanvasContext('industryRpsChart');
    const canvasWidth = 350;
    const canvasHeight = 100;
    const paddingLeft = 35;
    const paddingRight = 5;
    const topMargin = 15;
    const bottomMargin = 15;

    // 绘制完整边框
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    ctx.moveTo(paddingLeft, topMargin);
    ctx.lineTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.moveTo(paddingLeft, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.moveTo(canvasWidth - paddingRight, canvasHeight - bottomMargin);
    ctx.lineTo(canvasWidth - paddingRight, topMargin);
    ctx.moveTo(canvasWidth - paddingRight, topMargin);
    ctx.lineTo(paddingLeft, topMargin);
    ctx.stroke();

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(11);
    ctx.fillText('行业RPS趋势', paddingLeft + 5, topMargin - 3);

    // 绘制Y轴占位标签
    ctx.setFillStyle('#999');
    ctx.setFontSize(10);
    ctx.setTextAlign('right');
    for (let i = 0; i <= 2; i++) {
      const y = canvasHeight - bottomMargin - (i / 2) * (canvasHeight - topMargin - bottomMargin);
      ctx.fillText('--', paddingLeft - 3, y + 3);
    }

    ctx.draw();
  }
});
