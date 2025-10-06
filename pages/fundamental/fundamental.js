const app = getApp();

Page({
  data: {
    stockCode: '',
    stockName: '',
    displayValue: '', // 输入框显示的值
    reportDate: '',
    selectedPeriod: '',
    selectedPeriodIndex: 0,
    reportPeriods: [],
    stockSuggestions: [],
    searchTimer: null,
    showResult: false,
    growthInfo: [],
    rankInfo: [],
    scoreInfo: [],
    detailInfo: [],
    chartData: [],
    // EPS分析结果
    epsAnalysisResult: null,
    epsTableData: [],
    // 成长性分析相关
    epsMode: 'quarter',  // 新增：EPS模式，quarter(单季) 或 accumulated(累计)
    epsValuesData: null, // 新增：EPS值数据
    roeValuesData: null, // 新增：ROE值数据
    // 本地缓存相关
    allStocks: [],  // 所有股票数据（本地缓存）
    stocksLoaded: false  // 股票数据是否已加载
  },

  // 计算星级显示
  calculateStars: function(score) {
    // 将分数（0-100）转换为星级（0-5）
    const level = Math.max(0, Math.min(5, score / 20));
    const fullStars = Math.floor(level);
    const hasHalfStar = level - fullStars >= 0.5;
    const emptyStars = 5 - fullStars - (hasHalfStar ? 1 : 0);

    // 确定星级颜色等级：4星以上红色，2-3.5星黄色，2星以下绿色
    let colorLevel = '3'; // 默认黄色
    let starColor = 'yellow'; // 用于class命名
    if (level >= 4) {
      colorLevel = '4'; // 红色
      starColor = 'red';
    } else if (level < 2) {
      colorLevel = '1'; // 绿色
      starColor = 'green';
    }

    const display = [];
    
    // 实体星 - 直接带上颜色class
    for (let i = 0; i < fullStars; i++) {
      display.push({ type: 'filled', class: `star filled star-${starColor}` });
    }
    
    // 半星 - 直接带上颜色class
    if (hasHalfStar) {
      display.push({ type: 'half', class: `star half star-${starColor}` });
    }
    
    // 空星
    for (let i = 0; i < emptyStars; i++) {
      display.push({ type: 'empty', class: 'star empty' });
    }

    return { level, display, colorLevel, starColor };
  },

  onLoad: function() {
    this.loadAllStocks();  // 加载所有股票数据到本地
    this.initReportPeriods();
    this.initEPSTable(); // 初始化空表格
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

  // 初始化EPS表格（空数据）
  initEPSTable: function() {
    const emptyTableData = [
      {
        key: 'eps_growth_current',
        name: '当季EPS同比增长率',
        rank: null,
        score: '—',
        stars: this.calculateStars(0).display,
        level: 0,
        isHighStar: false,
        isTotal: false
      },
      {
        key: 'eps_3year',
        name: '近三年EPS同比增长率',
        rank: null,
        score: '—',
        stars: this.calculateStars(0).display,
        level: 0,
        isHighStar: false,
        isTotal: false
      },
      {
        key: 'eps_growth_last',
        name: '上季度EPS同比增长率',
        rank: null,
        score: '—',
        stars: this.calculateStars(0).display,
        level: 0,
        isHighStar: false,
        isTotal: false
      },
      {
        key: 'revenue_combined',
        name: '当季和上季营业收入同比增长率',
        rank: null,
        score: '—',
        stars: this.calculateStars(0).display,
        level: 0,
        isHighStar: false,
        isTotal: false
      },
      {
        key: 'eps_total_score',
        name: 'EPS综合评分',
        rank: null,
        score: '—',
        stars: this.calculateStars(0).display,
        level: 0,
        isHighStar: false,
        isTotal: true
      }
    ];

    this.setData({
      epsTableData: emptyTableData
    });
  },

  // 初始化报告期选项（近五年各季度，从最新开始）
  initReportPeriods: function() {
    const periods = [];
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1; // JavaScript月份从0开始
    
    // 定义季度信息
    const quarters = [
      { q: 'Q1', month: '03-31', name: '第一季度', endMonth: 3 },
      { q: 'Q2', month: '06-30', name: '第二季度', endMonth: 6 }, 
      { q: 'Q3', month: '09-30', name: '第三季度', endMonth: 9 },
      { q: 'Q4', month: '12-31', name: '第四季度', endMonth: 12 }
    ];

    // 生成近五年的季度选项，从最新的报告期开始
    for (let year = currentYear; year >= currentYear - 4; year--) {
      // 对于当前年份，只添加已经结束的季度
      if (year === currentYear) {
        for (let i = quarters.length - 1; i >= 0; i--) {
          const quarter = quarters[i];
          // 只有当前日期已经过了该季度结束月份，才添加该季度
          if (currentMonth > quarter.endMonth || 
              (currentMonth === quarter.endMonth && currentDate.getDate() >= 30)) {
            const date = `${year}-${quarter.month}`;
            const display = `${year}年${quarter.name} (${quarter.q})`;
            periods.push({ date, display });
          }
        }
      } else {
        // 对于往年，添加所有季度（从Q4到Q1的顺序）
        for (let i = quarters.length - 1; i >= 0; i--) {
          const quarter = quarters[i];
          const date = `${year}-${quarter.month}`;
          const display = `${year}年${quarter.name} (${quarter.q})`;
          periods.push({ date, display });
        }
      }
    }

    // 确保至少有一个选项
    if (periods.length === 0) {
      // 如果没有可用的报告期，添加上一年的Q4作为默认选项
      const lastYear = currentYear - 1;
      const date = `${lastYear}-12-31`;
      const display = `${lastYear}年第四季度 (Q4)`;
      periods.push({ date, display });
    }

    this.setData({
      reportPeriods: periods,
      selectedPeriod: periods[0].display,
      reportDate: periods[0].date,
      selectedPeriodIndex: 0
    });
  },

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

  onPeriodChange: function(e) {
    const index = e.detail.value;
    const period = this.data.reportPeriods[index];
    this.setData({
      selectedPeriodIndex: index,
      selectedPeriod: period.display,
      reportDate: period.date
    });
  },

  queryEPS: function() {
    console.log('=== queryEPS 开始执行 ===');
    console.log('当前页面数据状态:');
    console.log('stockCode:', this.data.stockCode);
    console.log('reportDate:', this.data.reportDate);
    console.log('API URL:', app.globalData.apiUrl);
    
    // 注释掉调试对话框，直接执行查询
    // wx.showModal({
    //   title: '调试信息',
    //   content: `股票代码: ${this.data.stockCode}\n报告期: ${this.data.reportDate}`,
    //   showCancel: false,
    //   success: (res) => {
    //     console.log('用户确认了调试信息');
    //     this.performEPSQuery();
    //   }
    // });
    
    // 直接执行查询
    this.performEPSQuery();
  },

  performEPSQuery: function() {
    console.log('=== performEPSQuery 开始执行 ===');
    
    if (!this.data.stockCode || !this.data.reportDate) {
      console.log('数据不完整，停止查询');
      wx.showToast({
        title: '请输入完整信息',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '查询中...'
    });

    const requestUrl = `${app.globalData.apiUrl}/eps_analysis`;
    const requestData = {
      stock_code: this.data.stockCode,
      report_date: this.data.reportDate
    };

    console.log('发送请求到:', requestUrl);
    console.log('请求数据:', requestData);

    wx.request({
      url: requestUrl,
      method: 'POST',
      data: requestData,
      header: {
        'content-type': 'application/json'
      },
      success: (res) => {
        console.log('=== 收到API响应 ===');
        console.log('响应状态码:', res.statusCode);
        console.log('响应数据:', res.data);
        
        wx.hideLoading();
        
        try {
          if (res.data && res.data.success) {
            console.log('API调用成功，开始处理数据');
            this.processEPSData(res.data.data);
          } else {
            console.log('API返回失败:', res.data);
            wx.showToast({
              title: res.data?.message || '查询失败',
              icon: 'none'
            });
          }
        } catch (error) {
          console.error('处理响应数据时出错:', error);
          wx.showToast({
            title: '数据处理出错',
            icon: 'none'
          });
        }
      },
      fail: (error) => {
        console.log('=== 请求失败 ===');
        console.log('错误信息:', error);
        wx.hideLoading();
        wx.showToast({
          title: '网络请求失败',
          icon: 'none'
        });
      },
      complete: () => {
        console.log('=== 请求完成 ===');
      }
    });
  },

  processEPSData: function(data) {
    console.log('=== processEPSData 开始执行 ===');
    console.log('接收到的数据:', data);

    // 新的API返回前端友好的分组数据结构
    const { growth_info, rank_info, score_info, detail_raw } = data;

    console.log('growth_info:', growth_info);
    console.log('rank_info:', rank_info);
    console.log('score_info:', score_info);

    // 处理EPS表格数据
    const tableData = this.buildEPSTableData(growth_info, rank_info, score_info);
    console.log('构建的表格数据:', tableData);

    this.setData({
      showResult: true,
      growthInfo: growth_info || [],
      rankInfo: rank_info || [],
      scoreInfo: score_info || [],
      detailInfo: detail_raw || [],
      epsAnalysisResult: data,
      epsTableData: tableData
    });

    console.log('更新后的epsTableData:', this.data.epsTableData);

    // 获取成长性分析数据
    this.getGrowthAnalysis();

    // 获取ROE分析数据
    this.getRoeAnalysis();
  },

  // 构建EPS表格数据
  buildEPSTableData: function(growthInfo, rankInfo, scoreInfo) {
    console.log('=== buildEPSTableData 开始执行 ===');
    console.log('输入参数:');
    console.log('growthInfo:', growthInfo);
    console.log('rankInfo:', rankInfo);
    console.log('scoreInfo:', scoreInfo);
    
    const tableData = [];
    
    // 定义要显示的指标映射
    const metrics = [
      {
        key: 'eps_growth_current',
        name: '当季EPS同比增长率',
        rankKey: 'rank_eps_current',
        scoreKey: 'score_eps_current'
      },
      {
        key: 'eps_3year',
        name: '近三年EPS同比增长率',
        rankKey: 'rank_eps_3year', // 现在有排名了
        scoreKey: 'score_eps_3year'
      },
      {
        key: 'eps_growth_last',
        name: '上季度EPS同比增长率',
        rankKey: 'rank_eps_last',
        scoreKey: 'score_eps_last'
      },
      {
        key: 'revenue_combined',
        name: '当季和上季营业收入同比增长率',
        rankKey: 'rank_revenue', // 现在有排名了
        scoreKey: 'score_revenue'
      },
      {
        key: 'eps_total_score',
        name: 'EPS综合评分',
        rankKey: 'rank_eps_total', // 现在也有排名了
        scoreKey: 'eps_total_score',
        isTotal: true
      }
    ];

    // 构建数据映射
    const rankMap = {};
    const scoreMap = {};
    
    if (rankInfo && Array.isArray(rankInfo)) {
      rankInfo.forEach(item => {
        rankMap[item.key] = item.value;
      });
    }
    
    if (scoreInfo && Array.isArray(scoreInfo)) {
      scoreInfo.forEach(item => {
        scoreMap[item.key] = item.value;
      });
    }

    console.log('rankMap:', rankMap);
    console.log('scoreMap:', scoreMap);

    // 构建表格数据
    metrics.forEach(metric => {
      const rank = metric.rankKey ? rankMap[metric.rankKey] : null;
      const scoreValue = scoreMap[metric.scoreKey] || 0;
      // 确保score是数字类型
      const score = typeof scoreValue === 'string' ? parseFloat(scoreValue) : scoreValue;
      const stars = this.calculateStars(score);
      const isHighStar = stars.level >= 4;
      
      console.log(`处理指标 ${metric.name}: rank=${rank}, score=${score} (原始值=${scoreValue})`);
      console.log(`星级计算结果: level=${stars.level}, colorLevel=${stars.colorLevel}, display=`, stars.display);
      
      tableData.push({
        key: metric.key,
        name: metric.name,
        rank: rank ? Math.round(parseFloat(rank)) : null,
        score: score ? score.toFixed(1) : '0.0',
        stars: stars.display,
        level: stars.level,
        colorLevel: stars.colorLevel, // 添加颜色等级
        isHighStar: isHighStar,
        isTotal: metric.isTotal || false
      });
    });

    console.log('最终表格数据:', tableData);
    return tableData;
  },

  getEPSTrend: function() {
    wx.request({
      url: `${app.globalData.apiUrl}/eps_trend`,
      method: 'POST',
      data: {
        stock_code: this.data.stockCode,
        start_date: '2020-03-31',
        end_date: '2025-06-30'
      },
      success: (res) => {
        if (res.data.success) {
          this.drawChart(res.data.data.trend_data);
        }
      }
    });
  },

  drawChart: function(trendData) {
    if (!trendData || trendData.length === 0) return;
    
    const ctx = wx.createCanvasContext('epsChart');
    const canvasWidth = 300; // 画布宽度
    const canvasHeight = 200; // 画布高度
    const padding = 30; // 边距
    const chartWidth = canvasWidth - 2 * padding;
    const chartHeight = canvasHeight - 2 * padding;
    
    // 找出最大值和最小值
    const scores = trendData.map(item => item.score);
    const maxScore = Math.max(...scores);
    const minScore = Math.min(...scores);
    const scoreRange = maxScore - minScore || 1;
    
    // 绘制坐标轴
    ctx.setStrokeStyle('#666');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // Y轴
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, canvasHeight - padding);
    // X轴
    ctx.moveTo(padding, canvasHeight - padding);
    ctx.lineTo(canvasWidth - padding, canvasHeight - padding);
    ctx.stroke();
    
    // 绘制折线图
    if (trendData.length > 1) {
      ctx.setStrokeStyle('#1e88e5');
      ctx.setLineWidth(2);
      ctx.beginPath();
      
      trendData.forEach((item, index) => {
        const x = padding + (index / (trendData.length - 1)) * chartWidth;
        const y = canvasHeight - padding - ((item.score - minScore) / scoreRange) * chartHeight;
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        
        // 绘制数据点
        ctx.setFillStyle('#1e88e5');
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, 2 * Math.PI);
        ctx.fill();
      });
      
      ctx.stroke();
    }
    
    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(16);
    ctx.fillText('EPS综合分趋势', canvasWidth / 2 - 40, 20);
    
    ctx.draw();
  },

  // === 成长性分析相关方法 ===

  onEpsModeChange: function(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({
      epsMode: mode
    });

    // 重新获取数据并绘制图表
    if (this.data.stockCode && this.data.reportDate) {
      this.getGrowthAnalysis();
    }
  },


  getGrowthAnalysis: function() {
    if (!this.data.stockCode || !this.data.reportDate) {
      return;
    }

    console.log('=== 开始获取成长性分析数据 ===');
    console.log('股票代码:', this.data.stockCode);
    console.log('报告期:', this.data.reportDate);

    // 显示加载提示
    wx.showLoading({
      title: '查询中...',
      mask: true
    });

    // 计算开始日期：最近6年（从6年前的Q1开始）
    const endDate = this.data.reportDate;
    const endYear = parseInt(endDate.substring(0, 4));
    const startYear = endYear - 5;  // 当前年-5 = 6年前
    const startDate = `${startYear}-03-31`;  // 从6年前的Q1开始

    const requestData = {
      stock_code: this.data.stockCode,
      start_date: startDate,  // 最近6年，从Q1开始
      end_date: endDate,
      eps_mode: this.data.epsMode
    };
    console.log('请求参数:', requestData);

    wx.request({
      url: `${app.globalData.apiUrl}/growth_analysis`,
      method: 'POST',
      timeout: 30000, // 缩短超时到30秒
      data: requestData,
      success: (res) => {
        wx.hideLoading();
        console.log('=== 成长性分析API完整响应 ===');
        console.log('响应状态:', res.statusCode);
        console.log('响应数据:', res.data);

        if (res.data.success) {
          console.log('=== 设置前端数据 ===');
          console.log('EPS值数据点:', res.data.data.eps_values?.length || 0);

          // 显示前几个数据点
          if (res.data.data.eps_values && res.data.data.eps_values.length > 0) {
            console.log('EPS值前5个数据点:');
            res.data.data.eps_values.slice(0, 5).forEach((item, index) => {
              console.log(`  ${index + 1}. ${item.date} (${item.quarter}): EPS=${item.eps}, 同比=${item.yoy_growth}%`);
            });
          }

          this.setData({
            epsValuesData: res.data.data.eps_values  // 保存EPS值数据
          });
          console.log('设置EPS数据完成');
          this.drawEpsBarChart();  // 只绘制EPS柱状图
        } else {
          console.log('获取EPS数据失败:', res.data.message);
          wx.showToast({
            title: '数据获取失败',
            icon: 'error',
            duration: 2000
          });
        }
      },
      fail: (error) => {
        wx.hideLoading();
        console.log('成长性分析请求失败:', error);

        wx.showToast({
          title: '查询失败',
          icon: 'error',
          duration: 2000
        });
      }
    });
  },


  drawEpsBarChart: function() {
    const ctx = wx.createCanvasContext('epsBarChart');
    const canvasWidth = 350;
    const canvasHeight = 200;  // 增加高度
    const paddingLeft = 30;
    const paddingRight = 20;  // 减小右侧padding，让右Y轴更靠右！
    const paddingTop = 35;
    const paddingBottom = 40;
    const chartWidth = canvasWidth - paddingLeft - paddingRight;
    const chartHeight = canvasHeight - paddingTop - paddingBottom;

    const data = this.data.epsValuesData || [];
    if (data.length === 0) {
      console.log('没有EPS值数据');
      return;
    }

    // 按年份分组
    const groupedData = {};
    data.forEach(item => {
      if (!groupedData[item.year]) {
        groupedData[item.year] = [];
      }
      groupedData[item.year].push(item);
    });

    const years = Object.keys(groupedData).sort();

    // 计算数据范围
    const epsValues = data.map(d => d.eps);
    const growthValues = data.map(d => d.yoy_growth).filter(v => v !== null);

    const maxEps = Math.max(...epsValues);
    const minEps = Math.min(...epsValues, 0);  // 确保包含0
    const epsRange = maxEps - minEps || 1;

    const maxGrowth = Math.max(...growthValues, 0);
    const minGrowth = Math.min(...growthValues, 0);
    const growthRange = maxGrowth - minGrowth || 1;

    console.log(`EPS范围: ${minEps.toFixed(2)} - ${maxEps.toFixed(2)}`);
    console.log(`增长率范围: ${minGrowth.toFixed(0)}% - ${maxGrowth.toFixed(0)}%`);

    // 绘制坐标轴
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // 左Y轴
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, canvasHeight - paddingBottom);
    // X轴
    ctx.moveTo(paddingLeft, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    // 右Y轴（增长率）
    ctx.moveTo(canvasWidth - paddingRight, paddingTop);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    ctx.stroke();

    // 左Y轴标签（EPS值）
    ctx.setFillStyle('#666');
    ctx.setFontSize(9);
    for (let i = 0; i <= 4; i++) {
      const value = minEps + (epsRange * i / 4);
      const y = canvasHeight - paddingBottom - (i / 4) * chartHeight;
      ctx.fillText(value.toFixed(2), 3, y + 3);
    }

    // 右Y轴标签（增长率%）
    ctx.setFillStyle('#FF6347');
    ctx.setFontSize(9);
    for (let i = 0; i <= 4; i++) {
      const value = minGrowth + (growthRange * i / 4);
      const y = canvasHeight - paddingBottom - (i / 4) * chartHeight;
      // 右Y轴在 350-20=330，标签画在轴线右侧5px处，即335
      ctx.fillText(value.toFixed(0) + '%', 335, y + 3);
    }

    // 绘制柱状图和趋势线 - X轴宽度=chartWidth，固定按24个柱子均匀分布
    const maxBars = 24;           // 最多24个季度
    const maxYears = 6;           // 最多6年
    const maxQuarterGaps = maxBars - maxYears;  // 24 - 6 = 18个季度间隔
    const maxYearGaps = maxYears - 1;           // 5个年份间隔

    // X轴总宽度 = chartWidth（从左Y轴到右Y轴）
    const availableWidth = chartWidth;

    // 计算每个柱子和间距的宽度：
    // 总宽度 = 24个柱子 + 18个季度间隔 + 5个年份间隔
    // 设：柱子宽度=w, 季度间隔=w*1.5, 年份间隔=w*3
    // availableWidth = 24w + 18*(w*1.5) + 5*(w*3) = 24w + 27w + 15w = 66w
    // w = availableWidth / 66
    const unitWidth = availableWidth / 66;
    const barWidth = unitWidth;
    const quarterGap = unitWidth * 1.5;
    const yearGap = unitWidth * 3;

    const scaledBarWidth = barWidth;
    const scaledQuarterGap = quarterGap;
    const scaledYearGap = yearGap;

    let currentX = paddingLeft;
    const trendPoints = [];

    years.forEach((year, yearIndex) => {
      const yearData = groupedData[year];
      const yearStartX = currentX;

      yearData.forEach((item, quarterIndex) => {
        // 绘制EPS柱状图（蓝色）
        const barHeight = ((item.eps - minEps) / epsRange) * chartHeight;
        const barY = canvasHeight - paddingBottom - barHeight;

        ctx.setFillStyle('#1E90FF');  // 蓝色柱状图
        ctx.fillRect(currentX, barY, scaledBarWidth, barHeight);

        // 计算增长率趋势点
        if (item.yoy_growth !== null) {
          const pointX = currentX + scaledBarWidth / 2;
          const pointY = canvasHeight - paddingBottom - ((item.yoy_growth - minGrowth) / growthRange) * chartHeight;
          trendPoints.push({x: pointX, y: pointY, growth: item.yoy_growth});
        }

        // 绘制Q1-Q4标签（第一行）
        ctx.setFillStyle('#666');
        ctx.setFontSize(8);
        ctx.fillText(item.quarter, currentX + scaledBarWidth/2 - 4, canvasHeight - paddingBottom + 12);

        currentX += scaledBarWidth + scaledQuarterGap;
      });

      // 绘制年份标签（第二行）
      const yearCenterX = yearStartX + (currentX - yearStartX - scaledQuarterGap) / 2;
      ctx.setFillStyle('#333');
      ctx.setFontSize(9);
      ctx.fillText(year, yearCenterX - 10, canvasHeight - paddingBottom + 25);

      // 年份间的额外间隔
      if (yearIndex < years.length - 1) {
        currentX += scaledYearGap - scaledQuarterGap;
      }
    });

    // 绘制同比增长趋势线（橙红色）
    if (trendPoints.length > 1) {
      ctx.setStrokeStyle('#FF6347');  // 橙红色趋势线
      ctx.setLineWidth(1.5);
      ctx.beginPath();

      trendPoints.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(point.x, point.y);
        } else {
          ctx.lineTo(point.x, point.y);
        }
      });
      ctx.stroke();

      // 绘制趋势点
      ctx.setFillStyle('#FF6347');
      trendPoints.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 2, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    // 绘制标题
    const title = this.data.epsMode === 'quarter' ? '单季EPS及同比增长' : '累计EPS及同比增长';
    ctx.setFillStyle('#333');
    ctx.setFontSize(12);
    ctx.fillText(title, 10, 18);

    // 绘制图例
    ctx.setFontSize(8);

    // 柱状图图例（蓝色）
    ctx.setFillStyle('#1E90FF');
    ctx.fillRect(canvasWidth - 110, 10, 10, 10);
    ctx.setFillStyle('#666');
    ctx.fillText('EPS值(左轴)', canvasWidth - 95, 17);

    // 趋势线图例（橙红色）
    ctx.setStrokeStyle('#FF6347');
    ctx.setLineWidth(2);
    ctx.beginPath();
    ctx.moveTo(canvasWidth - 110, 28);
    ctx.lineTo(canvasWidth - 100, 28);
    ctx.stroke();
    ctx.setFillStyle('#666');
    ctx.fillText('同比增长(右轴)', canvasWidth - 95, 31);

    ctx.draw();
  },

  drawGrowthChartsWithMockData: function() {
    // 使用模拟数据绘制图表
    const mockData = {
      stock_growth_trend: [
        { date: '2020-03-31', growth_rate: 15.2, quarter: 'Q1' },
        { date: '2020-06-30', growth_rate: 18.5, quarter: 'Q2' },
        { date: '2020-09-30', growth_rate: 12.1, quarter: 'Q3' },
        { date: '2020-12-31', growth_rate: 25.3, quarter: 'Q4' },
        { date: '2021-03-31', growth_rate: 28.9, quarter: 'Q1' },
        { date: '2021-06-30', growth_rate: 21.2, quarter: 'Q2' },
        { date: '2021-09-30', growth_rate: 19.8, quarter: 'Q3' },
        { date: '2021-12-31', growth_rate: 23.4, quarter: 'Q4' },
        { date: '2022-03-31', growth_rate: 26.1, quarter: 'Q1' },
        { date: '2022-06-30', growth_rate: 24.7, quarter: 'Q2' },
        { date: '2022-09-30', growth_rate: 27.3, quarter: 'Q3' },
        { date: '2022-12-31', growth_rate: 29.6, quarter: 'Q4' }
      ],
      market_growth_trend: [
        { date: '2020-03-31', growth_rate: 12.1, quarter: 'Q1' },
        { date: '2020-06-30', growth_rate: 14.2, quarter: 'Q2' },
        { date: '2020-09-30', growth_rate: 10.8, quarter: 'Q3' },
        { date: '2020-12-31', growth_rate: 16.5, quarter: 'Q4' },
        { date: '2021-03-31', growth_rate: 18.2, quarter: 'Q1' },
        { date: '2021-06-30', growth_rate: 15.9, quarter: 'Q2' },
        { date: '2021-09-30', growth_rate: 14.1, quarter: 'Q3' },
        { date: '2021-12-31', growth_rate: 17.8, quarter: 'Q4' },
        { date: '2022-03-31', growth_rate: 19.4, quarter: 'Q1' },
        { date: '2022-06-30', growth_rate: 18.1, quarter: 'Q2' },
        { date: '2022-09-30', growth_rate: 20.2, quarter: 'Q3' },
        { date: '2022-12-31', growth_rate: 22.1, quarter: 'Q4' }
      ],
      eps_score_trend: [
        { date: '2020-03-31', eps_score: 65.2, quarter: 'Q1' },
        { date: '2020-06-30', eps_score: 68.5, quarter: 'Q2' },
        { date: '2020-09-30', eps_score: 72.1, quarter: 'Q3' },
        { date: '2020-12-31', eps_score: 75.3, quarter: 'Q4' },
        { date: '2021-03-31', eps_score: 78.9, quarter: 'Q1' },
        { date: '2021-06-30', eps_score: 71.2, quarter: 'Q2' },
        { date: '2021-09-30', eps_score: 69.8, quarter: 'Q3' },
        { date: '2021-12-31', eps_score: 73.4, quarter: 'Q4' },
        { date: '2022-03-31', eps_score: 76.1, quarter: 'Q1' },
        { date: '2022-06-30', eps_score: 74.7, quarter: 'Q2' },
        { date: '2022-09-30', eps_score: 77.3, quarter: 'Q3' },
        { date: '2022-12-31', eps_score: 79.6, quarter: 'Q4' }
      ]
    };

    this.setData({
      growthAnalysisData: mockData
    });

    this.drawGrowthTrendChart();
    this.drawEpsScoreChart();
  },

  drawGrowthTrendChart: function() {
    const ctx = wx.createCanvasContext('growthChart');
    const canvasWidth = 350;
    const canvasHeight = 200;
    const padding = 40;
    const chartWidth = canvasWidth - 2 * padding;
    const chartHeight = canvasHeight - 2 * padding;

    const stockData = this.data.growthAnalysisData.stock_growth_trend || [];
    const marketData = this.data.growthAnalysisData.market_growth_trend || [];

    if (stockData.length === 0) {
      return;
    }

    // 合并数据找出最大最小值
    const allValues = [...stockData.map(d => d.growth_rate), ...marketData.map(d => d.growth_rate)];
    const maxValue = Math.max(...allValues);
    const minValue = Math.min(...allValues);
    const valueRange = maxValue - minValue || 1;

    console.log(`增长率数据范围: ${minValue.toFixed(2)}% - ${maxValue.toFixed(2)}%`); // 调试信息

    // 绘制坐标轴
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // Y轴
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, canvasHeight - padding);
    // X轴
    ctx.moveTo(padding, canvasHeight - padding);
    ctx.lineTo(canvasWidth - padding, canvasHeight - padding);
    ctx.stroke();

    // 绘制Y轴刻度和标签
    const yAxisSteps = 5; // Y轴分成5段
    ctx.setFillStyle('#666');
    ctx.setFontSize(10);
    
    for (let i = 0; i <= yAxisSteps; i++) {
      const yValue = minValue + (valueRange * i / yAxisSteps);
      const yPos = canvasHeight - padding - (i / yAxisSteps) * chartHeight;
      
      // 绘制刻度线
      ctx.setStrokeStyle('#ccc');
      ctx.beginPath();
      ctx.moveTo(padding - 5, yPos);
      ctx.lineTo(padding, yPos);
      ctx.stroke();
      
      // 绘制数值标签
      ctx.setFillStyle('#666');
      ctx.fillText(yValue.toFixed(0) + '%', 5, yPos + 3);
      
      // 绘制网格线（除了最上和最下）
      if (i > 0 && i < yAxisSteps) {
        ctx.setStrokeStyle('#f0f0f0');
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(padding, yPos);
        ctx.lineTo(canvasWidth - padding, yPos);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 绘制X轴标签（显示年份和季度）
    if (stockData.length > 0) {
      ctx.setFillStyle('#666');
      ctx.setFontSize(9);
      
      // 每隔几个点显示一个年份标签
      const labelStep = Math.max(1, Math.floor(stockData.length / 6));
      for (let i = 0; i < stockData.length; i += labelStep) {
        const x = padding + (i / (stockData.length - 1)) * chartWidth;
        const year = stockData[i].date.substring(0, 4);
        const quarter = stockData[i].quarter;
        ctx.fillText(year + quarter, x - 15, canvasHeight - 5);
      }
    }

    // 绘制0基准线
    if (minValue < 0 && maxValue > 0) {
      const zeroY = canvasHeight - padding - ((0 - minValue) / valueRange) * chartHeight;
      ctx.setStrokeStyle('#ff0000');
      ctx.setLineWidth(1);
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(padding, zeroY);
      ctx.lineTo(canvasWidth - padding, zeroY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 绘制股票增长率曲线（蓝色）
    if (stockData.length > 1) {
      ctx.setStrokeStyle('#1e88e5');
      ctx.setLineWidth(2);
      ctx.beginPath();
      
      const stockPoints = [];
      stockData.forEach((item, index) => {
        const x = padding + (index / (stockData.length - 1)) * chartWidth;
        const y = canvasHeight - padding - ((item.growth_rate - minValue) / valueRange) * chartHeight;
        stockPoints.push({x, y, value: item.growth_rate});
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      
      // 绘制数据点
      ctx.setFillStyle('#1e88e5');
      stockPoints.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 3, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    // 绘制市场增长率曲线（橙色）
    if (marketData.length > 1) {
      ctx.setStrokeStyle('#ff9800');
      ctx.setLineWidth(2);
      ctx.beginPath();
      
      const marketPoints = [];
      marketData.forEach((item, index) => {
        const x = padding + (index / (marketData.length - 1)) * chartWidth;
        const y = canvasHeight - padding - ((item.growth_rate - minValue) / valueRange) * chartHeight;
        marketPoints.push({x, y, value: item.growth_rate});
        
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      
      // 绘制数据点
      ctx.setFillStyle('#ff9800');
      marketPoints.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 3, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    // 绘制图例 - 使用后端返回的动态标签，右上角位置，往上移避免与曲线重叠
    const trendLabels = this.data.growthAnalysisData.trend_labels || {
      primary: "单季EPS增长率",
      secondary: "市场单季EPS增长率中位数"
    };
    
    ctx.setFontSize(9);
    
    // 绘制图例背景 (右上角位置，更靠上避免与曲线重叠，高度缩短)
    ctx.setFillStyle('#f8f8f8');
    ctx.fillRect(canvasWidth - 120, 5, 115, 25);
    
    // 绘制图例项
    ctx.setFillStyle('#1e88e5');
    ctx.fillRect(canvasWidth - 115, 10, 10, 2);
    ctx.fillText(trendLabels.primary, canvasWidth - 102, 14);
    
    ctx.setFillStyle('#ff9800');
    ctx.fillRect(canvasWidth - 115, 20, 10, 2);
    ctx.fillText(trendLabels.secondary, canvasWidth - 102, 24);

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(14);
    ctx.fillText('成长性对比分析', 10, 20);

    ctx.draw();
  },

  getRoeAnalysis: function() {
    if (!this.data.stockCode || !this.data.reportDate) {
      return;
    }

    console.log('=== 开始获取ROE分析数据 ===');
    console.log('股票代码:', this.data.stockCode);
    console.log('报告期:', this.data.reportDate);

    // 计算开始日期：最近6年（从6年前的Q1开始）
    const endDate = this.data.reportDate;
    const endYear = parseInt(endDate.substring(0, 4));
    const startYear = endYear - 5;  // 当前年-5 = 6年前
    const startDate = `${startYear}-03-31`;  // 从6年前的Q1开始

    const requestData = {
      stock_code: this.data.stockCode,
      start_date: startDate,
      end_date: endDate
    };
    console.log('ROE请求参数:', requestData);

    wx.request({
      url: `${app.globalData.apiUrl}/roe_analysis`,
      method: 'POST',
      timeout: 30000,
      data: requestData,
      success: (res) => {
        console.log('=== ROE分析API响应 ===');
        console.log('响应状态:', res.statusCode);
        console.log('响应数据:', res.data);

        if (res.data.success) {
          console.log('ROE值数据点:', res.data.data.roe_values?.length || 0);

          if (res.data.data.roe_values && res.data.data.roe_values.length > 0) {
            console.log('ROE值前5个数据点:');
            res.data.data.roe_values.slice(0, 5).forEach((item, index) => {
              console.log(`  ${index + 1}. ${item.date} (${item.quarter}): ROE=${item.roe}%, 同比增长=${item.yoy_growth}%`);
            });
          }

          this.setData({
            roeValuesData: res.data.data.roe_values
          });
          console.log('设置ROE数据完成');
          this.drawRoeBarChart();  // 绘制ROE柱状图
        } else {
          console.log('获取ROE数据失败:', res.data.message);
        }
      },
      fail: (error) => {
        console.log('ROE分析请求失败:', error);
      }
    });
  },

  drawRoeBarChart: function() {
    const ctx = wx.createCanvasContext('roeBarChart');
    const canvasWidth = 350;
    const canvasHeight = 200;
    const paddingLeft = 30;
    const paddingRight = 20;
    const paddingTop = 35;
    const paddingBottom = 40;
    const chartWidth = canvasWidth - paddingLeft - paddingRight;
    const chartHeight = canvasHeight - paddingTop - paddingBottom;

    const data = this.data.roeValuesData || [];
    if (data.length === 0) {
      console.log('没有ROE值数据');
      return;
    }

    // 按年份分组
    const groupedData = {};
    data.forEach(item => {
      if (!groupedData[item.year]) {
        groupedData[item.year] = [];
      }
      groupedData[item.year].push(item);
    });

    const years = Object.keys(groupedData).sort();

    // 计算数据范围
    const roeValues = data.map(d => d.roe);
    const growthValues = data.map(d => d.yoy_growth).filter(v => v !== null);

    const maxRoe = Math.max(...roeValues);
    const minRoe = Math.min(...roeValues, 0);
    const roeRange = maxRoe - minRoe || 1;

    const maxGrowth = Math.max(...growthValues, 0);
    const minGrowth = Math.min(...growthValues, 0);
    const growthRange = maxGrowth - minGrowth || 1;

    console.log(`ROE范围: ${minRoe.toFixed(2)}% - ${maxRoe.toFixed(2)}%`);
    console.log(`增长率范围: ${minGrowth.toFixed(0)}% - ${maxGrowth.toFixed(0)}%`);

    // 绘制坐标轴
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // 左Y轴
    ctx.moveTo(paddingLeft, paddingTop);
    ctx.lineTo(paddingLeft, canvasHeight - paddingBottom);
    // X轴
    ctx.moveTo(paddingLeft, canvasHeight - paddingBottom);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    // 右Y轴（增长率）
    ctx.moveTo(canvasWidth - paddingRight, paddingTop);
    ctx.lineTo(canvasWidth - paddingRight, canvasHeight - paddingBottom);
    ctx.stroke();

    // 左Y轴标签（ROE%）
    ctx.setFillStyle('#666');
    ctx.setFontSize(9);
    for (let i = 0; i <= 4; i++) {
      const value = minRoe + (roeRange * i / 4);
      const y = canvasHeight - paddingBottom - (i / 4) * chartHeight;
      ctx.fillText(value.toFixed(1) + '%', 3, y + 3);
    }

    // 右Y轴标签（增长率%）
    ctx.setFillStyle('#FF6347');
    ctx.setFontSize(9);
    for (let i = 0; i <= 4; i++) {
      const value = minGrowth + (growthRange * i / 4);
      const y = canvasHeight - paddingBottom - (i / 4) * chartHeight;
      ctx.fillText(value.toFixed(0) + '%', 335, y + 3);
    }

    // 绘制柱状图和趋势线
    const maxBars = 24;
    const maxYears = 6;
    const maxQuarterGaps = maxBars - maxYears;
    const maxYearGaps = maxYears - 1;
    const availableWidth = chartWidth;

    const unitWidth = availableWidth / 66;
    const barWidth = unitWidth;
    const quarterGap = unitWidth * 1.5;
    const yearGap = unitWidth * 3;

    let currentX = paddingLeft;
    const trendPoints = [];

    years.forEach((year, yearIndex) => {
      const yearData = groupedData[year];
      const yearStartX = currentX;

      yearData.forEach((item, quarterIndex) => {
        // 绘制ROE柱状图（绿色）
        const barHeight = ((item.roe - minRoe) / roeRange) * chartHeight;
        const barY = canvasHeight - paddingBottom - barHeight;

        ctx.setFillStyle('#4CAF50');  // 绿色柱状图
        ctx.fillRect(currentX, barY, barWidth, barHeight);

        // 计算增长率趋势点
        if (item.yoy_growth !== null) {
          const pointX = currentX + barWidth / 2;
          const pointY = canvasHeight - paddingBottom - ((item.yoy_growth - minGrowth) / growthRange) * chartHeight;
          trendPoints.push({x: pointX, y: pointY, growth: item.yoy_growth});
        }

        // 绘制Q1-Q4标签
        ctx.setFillStyle('#666');
        ctx.setFontSize(8);
        ctx.fillText(item.quarter, currentX + barWidth/2 - 4, canvasHeight - paddingBottom + 12);

        currentX += barWidth + quarterGap;
      });

      // 绘制年份标签
      const yearCenterX = yearStartX + (currentX - yearStartX - quarterGap) / 2;
      ctx.setFillStyle('#333');
      ctx.setFontSize(9);
      ctx.fillText(year, yearCenterX - 10, canvasHeight - paddingBottom + 25);

      // 年份间的额外间隔
      if (yearIndex < years.length - 1) {
        currentX += yearGap - quarterGap;
      }
    });

    // 绘制同比增长趋势线（橙红色）
    if (trendPoints.length > 1) {
      ctx.setStrokeStyle('#FF6347');
      ctx.setLineWidth(1.5);
      ctx.beginPath();

      trendPoints.forEach((point, index) => {
        if (index === 0) {
          ctx.moveTo(point.x, point.y);
        } else {
          ctx.lineTo(point.x, point.y);
        }
      });
      ctx.stroke();

      // 绘制趋势点
      ctx.setFillStyle('#FF6347');
      trendPoints.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 2, 0, 2 * Math.PI);
        ctx.fill();
      });
    }

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(12);
    ctx.fillText('加权ROE及同比变化', 10, 18);

    // 绘制图例
    ctx.setFontSize(8);

    // 柱状图图例（绿色）
    ctx.setFillStyle('#4CAF50');
    ctx.fillRect(canvasWidth - 110, 10, 10, 10);
    ctx.setFillStyle('#666');
    ctx.fillText('ROE%(左轴)', canvasWidth - 95, 17);

    // 趋势线图例（橙红色）
    ctx.setStrokeStyle('#FF6347');
    ctx.setLineWidth(2);
    ctx.beginPath();
    ctx.moveTo(canvasWidth - 110, 28);
    ctx.lineTo(canvasWidth - 100, 28);
    ctx.stroke();
    ctx.setFillStyle('#666');
    ctx.fillText('同比增长%(右轴)', canvasWidth - 95, 31);

    ctx.draw();
  },

  drawEpsScoreChart: function() {
    const ctx = wx.createCanvasContext('epsScoreChart');
    const canvasWidth = 350;
    const canvasHeight = 175;
    const padding = 40;
    const chartWidth = canvasWidth - 2 * padding;
    const chartHeight = canvasHeight - 2 * padding;

    const data = this.data.growthAnalysisData.eps_score_trend || [];

    // 添加调试信息
    console.log('EPS综合评分原始数据:', data);
    console.log('数据数量:', data.length);
    console.log('最新数据日期:', data.length > 0 ? data[data.length - 1].date : '无数据');

    if (data.length === 0) {
      // 如果没有数据，显示提示信息
      ctx.setFillStyle('#666');
      ctx.setFontSize(16);
      ctx.fillText('暂无EPS综合评分数据', canvasWidth / 2 - 80, canvasHeight / 2);
      ctx.draw();
      return;
    }

    // 按年份分组数据
    const groupedData = {};
    data.forEach(item => {
      const year = item.date.substring(0, 4);
      if (!groupedData[year]) {
        groupedData[year] = [];
      }
      groupedData[year].push(item);
    });

    const years = Object.keys(groupedData).sort();
    console.log('按年份分组后的数据:', groupedData);
    console.log('年份列表:', years);

    const maxScore = Math.max(...data.map(d => d.eps_score));
    const minScore = Math.min(...data.map(d => d.eps_score));
    const scoreRange = maxScore - minScore || 1;

    console.log(`评分范围: ${minScore} - ${maxScore}`);

    // 绘制坐标轴
    ctx.setStrokeStyle('#ccc');
    ctx.setLineWidth(1);
    ctx.beginPath();
    // Y轴
    ctx.moveTo(padding, padding);
    ctx.lineTo(padding, canvasHeight - padding);
    // X轴
    ctx.moveTo(padding, canvasHeight - padding);
    ctx.lineTo(canvasWidth - padding, canvasHeight - padding);
    ctx.stroke();

    // 绘制柱状图
    const barColors = ['#E74C3C', '#F39C12', '#27AE60', '#8E44AD'];
    const barWidth = 8;
    const quarterGap = 2;
    const yearGap = 15;
    
    let currentX = padding + 10;
    
    years.forEach((year, yearIndex) => {
      const yearData = groupedData[year];
      const yearStartX = currentX;
      
      console.log(`正在绘制${year}年数据:`, yearData);
      
      yearData.forEach((item, quarterIndex) => {
        const barHeight = (item.eps_score - minScore) / scoreRange * chartHeight;
        const barY = canvasHeight - padding - barHeight;
        
        // 修复季度颜色匹配逻辑
        const quarterMap = {'Q1': 0, 'Q2': 1, 'Q3': 2, 'Q4': 3};
        const colorIndex = quarterMap[item.quarter] || quarterIndex;
        
        console.log(`绘制${year}年${item.quarter}: 评分=${item.eps_score}, 颜色索引=${colorIndex}`);
        
        ctx.setFillStyle(barColors[colorIndex] || '#666');
        ctx.fillRect(currentX, barY, barWidth, barHeight);
        
        // 绘制数值标签
        ctx.setFillStyle('#333');
        ctx.setFontSize(8);
        ctx.fillText(item.eps_score.toFixed(0), currentX - 5, barY - 5);
        
        // 绘制季度标签 (Q1, Q2, Q3, Q4)
        ctx.setFillStyle('#666');
        ctx.setFontSize(8);
        const quarterCenterX = currentX + barWidth / 2;
        ctx.fillText(item.quarter, quarterCenterX - 5, canvasHeight - padding + 12);
        
        currentX += barWidth + quarterGap;
      });
      
      // 绘制年份标签 (放在季度标签下方)
      const yearCenterX = yearStartX + (currentX - yearStartX - quarterGap) / 2;
      ctx.setFillStyle('#333');
      ctx.setFontSize(12);
      ctx.fillText(year, yearCenterX - 10, canvasHeight - padding + 25);
      
      currentX += yearGap - quarterGap;
    });

    // 绘制标题
    ctx.setFillStyle('#333');
    ctx.setFontSize(14);
    ctx.fillText('EPS综合评分趋势', 10, 20);

    ctx.draw();
  }
});
