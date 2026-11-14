// 把就诊/复查预约加到手机系统日历，由手机负责提醒；不经过任何服务器。
// 提醒时间：就诊前一天晚上 8 点。

function addVisitToCalendar({ date, time, hospital, dept, memberName }) {
  if (!date) return Promise.reject(new Error('请先选日期'));
  const [y, m, d] = date.split('-').map(Number);
  const hasTime = !!time;
  const [hh, mm] = hasTime ? time.split(':').map(Number) : [0, 0];
  const start = new Date(y, m - 1, d, hh, mm, 0);
  const remind = new Date(y, m - 1, d - 1, 20, 0, 0);
  const startTime = Math.floor(start.getTime() / 1000);
  const alarmOffset = Math.max(0, Math.floor((start.getTime() - remind.getTime()) / 1000));
  const who = memberName ? memberName + ' · ' : '';
  return new Promise((resolve, reject) => {
    wx.addPhoneCalendar({
      title: `${who}就诊：${hospital || ''}${dept ? ' ' + dept : ''}`,
      startTime,
      allDay: !hasTime,
      location: hospital || '',
      description: '来自「一家医记」。记得带上病历、医保卡和上次的检查单。',
      alarm: true,
      alarmOffset,
      success: resolve,
      fail: err => reject(err)
    });
  });
}

module.exports = { addVisitToCalendar };
