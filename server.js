const express = require('express');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const path = require('path');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 初始化数据库
const adapter = new FileSync(path.join(__dirname, 'data', 'db.json'));
const db = low(adapter);
db.defaults({ 
  records: [],
  meta: { createTime: new Date().toISOString() } 
}).write();

// 提交评分接口（新增餐别数量限制）
app.post('/submit', (req, res) => {
  try {
    const { name, classOrDepartment, meal, rating, suggestion } = req.body;
    // 1. 基础字段校验
    if (!name || !classOrDepartment || !meal || rating === undefined || !suggestion) {
      return res.status(400).send('请填写所有必填字段');
    }
    // 2. 计算当日日期（本地化，与存储的date字段一致）
    const today = new Date().toLocaleDateString('zh-CN');
    // 3. 查询当日该餐别已有记录数
    const todayMealRecords = db.get('records')
      .filter({ 
        date: today,  // 当日
        meal: meal    // 该餐别
      }).value().length;
    // 4. 校验是否超过10条（已有≥10则拒绝）
    if (todayMealRecords >= 10) {
      const mealName = meal === 'breakfast' ? '早餐' : meal === 'lunch' ? '午餐' : '晚餐';
      return res.status(400).send(`今日${mealName}评分记录已达10条上限，无法继续提交`);
    }
    // 5. 校验通过，存入数据
    const record = {
      id: uuidv4(),
      name,
      classOrDepartment,
      meal,
      rating: parseInt(rating),
      suggestion,
      submitTime: new Date().toLocaleString('zh-CN'),
      date: today
    };
    db.get('records').push(record).write();
    res.send('提交成功');
  } catch (error) {
    console.error('提交接口错误:', error);
    res.status(500).send('服务器内部错误');
  }
});

// 新增：查询当日某餐别剩余可提交数量接口（供前端提前提示）
app.get('/remaining/:meal', (req, res) => {
  try {
    const meal = req.params.meal;
    const today = new Date().toLocaleDateString('zh-CN');
    const todayMealRecords = db.get('records')
      .filter({ date: today, meal: meal })
      .value().length;
    const remaining = 10 - todayMealRecords;
    res.json({ remaining, total: 10 });
  } catch (error) {
    console.error('剩余数量查询接口错误:', error);
    res.status(500).send('查询剩余数量失败');
  }
});

// 原有查询、导出接口保持不变
app.get('/query/:date', (req, res) => {
  try {
    const queryDate = req.params.date;
    const formattedQueryDate = new Date(queryDate).toLocaleDateString('zh-CN');
    const records = db.get('records').filter({ date: formattedQueryDate }).value();
    const result = {
      breakfast: records.filter(r => r.meal === 'breakfast'),
      lunch: records.filter(r => r.meal === 'lunch'),
      dinner: records.filter(r => r.meal === 'dinner')
    };
    res.json(result);
  } catch (error) {
    console.error('查询接口错误:', error);
    res.status(500).send('查询失败');
  }
});

app.get('/export/:date', (req, res) => {
  try {
    const queryDate = req.params.date;
    const formattedQueryDate = new Date(queryDate).toLocaleDateString('zh-CN');
    const records = db.get('records').filter({ date: formattedQueryDate }).value();
    
    const csvHeader = '姓名,班级/部门,餐别,评分,建议,提交时间\n';
    const csvBody = records.map(record => {
      const safeSuggestion = record.suggestion.replace(/,/g, '，');
      return `${record.name},${record.classOrDepartment},${record.meal === 'breakfast' ? '早餐' : record.meal === 'lunch' ? '午餐' : '晚餐'},${record.rating},${safeSuggestion},${record.submitTime}`;
    }).join('\n');
    const csvContent = csvHeader + csvBody;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=canteen_survey_${queryDate}.csv`);
    res.send(csvContent);
  } catch (error) {
    console.error('导出接口错误:', error);
    res.status(500).send('导出失败');
  }
});

// 启动服务
app.listen(PORT, () => {
  const os = require('os');
  const networkInterfaces = os.networkInterfaces();
  let localIp = '127.0.0.1';
  for (const interfaceName in networkInterfaces) {
    const interfaces = networkInterfaces[interfaceName];
    for (const iface of interfaces) {
      if (iface.family === 'IPv4' && !iface.internal) {
        localIp = iface.address;
        break;
      }
    }
    if (localIp !== '127.0.0.1') break;
  }
  console.log(`服务已启动！`);
  console.log(`本地访问: http://127.0.0.1:${PORT}`);
  console.log(`局域网访问: http://${localIp}:${PORT}`);
});