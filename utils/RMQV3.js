var Stomp = require('./stomp').Stomp
var rmqData = []
var _isReconnecting = false   // 重连锁，防止并发重连
var _reconnectCount = 0       // 重连次数（指数退避）
var _reconnectTimer = null    // 重连定时器

var ws = {
  send: sendSocketMessage,
  close: SocketClose,
}
// ArrayBuffer 转 UTF-8 字符串（新基础库默认 binaryType=arraybuffer，STOMP 帧会以 ArrayBuffer 返回）
function ab2str(buf) {
  var bytes = new Uint8Array(buf);
  var out = '';
  var i = 0;
  var len = bytes.length;
  while (i < len) {
    var c = bytes[i++];
    if (c < 0x80) {
      out += String.fromCharCode(c);
    } else if (c < 0xE0) {
      out += String.fromCharCode(((c & 0x1F) << 6) | (bytes[i++] & 0x3F));
    } else if (c < 0xF0) {
      out += String.fromCharCode(((c & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F));
    } else {
      var cp = ((c & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      if (cp >= 0x10000) {
        var s = cp - 0x10000;
        out += String.fromCharCode(0xD800 + (s >> 10), 0xDC00 + (s & 0x3FF));
      } else {
        out += String.fromCharCode(cp);
      }
    }
  }
  return out;
}
function sendSocketMessage(msg) {
  // console.log(msg);
  wx.sendSocketMessage({
    data: msg
  })
}
function SocketClose(e){
  // ★ 关键修复：不再在此处调用 wx.closeSocket()，防止死循环：
  //   SocketClose → wx.closeSocket → onSocketClose → RMQclient.disconnect → ws.close → SocketClose
  console.log('ATim--SocketClose')
  var app = getApp();
  // 安全清理
  if (app.globalData.RMQclient) {
    try { app.globalData.RMQclient._cleanUp(); } catch(err) {}
    app.globalData.RMQclient = null;
  }
  // 指数退避重连
  _reconnectCount++;
  if (_reconnectCount > 10) {
    console.error('ATim--RMQ重连次数已达上限(' + _reconnectCount + ')，停止重连。请检查 mq6.fsmbdlkj.com SSL证书。');
    _isReconnecting = false;
    return;
  }
  var delay = Math.min(5000 * Math.pow(2, _reconnectCount - 1), 60000);
  console.log('ATim--WS第' + _reconnectCount + '次重连，将在' + (delay/1000) + '秒后执行');
  if (app.globalData.customerInf && app.globalData.customerInf.userCode) {
    if (_reconnectTimer) clearTimeout(_reconnectTimer);
    _reconnectTimer = setTimeout(function(){
      _isReconnecting = false;
      initSocket(app.globalData.customerInf.userCode);
    }, delay);
  }
}
function spawnUUID(){
  let s = [];
  let hexDigits = "0123456789abcdef";
  for (var i = 0; i < 32; i++) {
    s[i] = hexDigits.substr(Math.floor(Math.random() * 0x10), 1);
  }
  s[14] = "4";
  s[19] = hexDigits.substr((s[19] & 0x3) | 0x8, 1);
  return s.join("").replace("-","");
}
function initSocket(userCode){
  var app = getApp()

  // 防止并发重连
  if (_isReconnecting) {
    console.log('ATim--正在重连中，跳过重复的 initSocket 调用');
    return;
  }

  // 检查 rmqData 是否已加载
  if (!app.globalData.rmqData || !app.globalData.rmqData.mqtt_url) {
    console.log('ATim--rmqData 未就绪，3秒后重试');
    _isReconnecting = false;
    setTimeout(function(){
      initSocket(userCode);
    }, 3000);
    return;
  }

  // 安全检测已有连接（防止空指针崩溃）
  if (app.globalData.RMQclient && app.globalData.RMQclient.connected) {
    console.log('ATim--RMQ WebSocket 已连接，跳过');
    return;
  }

  // 清理旧客户端
  if (app.globalData.RMQclient) {
    try { app.globalData.RMQclient._cleanUp(); } catch(err) {}
    app.globalData.RMQclient = null;
  }

  _isReconnecting = true;
  rmqData = app.globalData.rmqData;
  var rq_rul='wss://'+rmqData.mqtt_url+'/ws';
  //var rq_rul='wss://'+'124.71.208.212:443/ws';
  console.log('ATim--开始连接 WebSocket: ' + rq_rul);

  // 先关闭旧连接
  try { wx.closeSocket(); } catch(err) {}

  wx.connectSocket({
    url: rq_rul,
    header: {
      login: rmqData.mqtt_username,
      passcode: rmqData.mqtt_password,
      'client-id': spawnUUID()
    },
    success() {
      initRabbitMQ(userCode,rmqData.mqtt_queue_pre)
    },
    fail(err) {
      console.error('ATim--WebSocket 连接失败', err);
      _isReconnecting = false;
      // 失败后延迟重试
      setTimeout(function(){
        _isReconnecting = false;
        initSocket(userCode);
      }, 10000);
    }
  })
}
function initRabbitMQ(userCode,hj){
  var app = getApp()
  console.log('ATim--进入通信服务初始化'+userCode)
  let that = this
  wx.onSocketOpen(function (res) {
    console.log('wx.onSocketOpen成功')
    _isReconnecting = false;
    _reconnectCount = 0;  // 连接成功，重置重连计数
    ws.onopen();
  })
  wx.onSocketClose(function (res) {
    console.log('ATim--wx.onSocketClose', res);
    // 安全清理（不在此处重连，由 STOMP 层触发 SocketClose 统一处理）
    if (app.globalData.RMQclient) {
      try { app.globalData.RMQclient._cleanUp(); } catch(err) {}
    }
  })
  wx.onSocketError(function(result) {
    console.error('ATim--wx.onSocketError', result);
    _isReconnecting = false;
    // 安全清理
    if (app.globalData.RMQclient) {
      try { app.globalData.RMQclient._cleanUp(); } catch(err) {}
    }
  })
  wx.onSocketMessage(function (res) {

    if (res && res.data) {
      let value = res.data;
      // 兼容 ArrayBuffer：新基础库默认 binaryType=arraybuffer，STOMP 帧会以 ArrayBuffer 返回
      if (typeof value !== 'string') {
        value = ab2str(value);
      }
      let code = value.charCodeAt(value.length - 1);
      
      if (code !== 0x00) {
        value += String.fromCharCode(0x00);
        res.data = value;
       
      }
    }
    console.log(res);
     ws.onmessage(res)
 
  })
  app.globalData.RMQclient = Stomp.over(ws);
  Stomp.setInterval = function (interval, f) {
    return setInterval(f, interval);
  };
  Stomp.clearInterval = function (id) {
    return clearInterval(id);
  };
  let destination = hj + "qgqc_" + userCode;
  console.log('ATim--用户标识' + destination)
  app.globalData.RMQclient.connect('smp', 'smp83131326', function (sessionId) {

    app.globalData.RMQclient.subscribe(destination, function (body, headers) {

      console.log("app.globalData.RMQclient.subscribe:",body)
      var dataTest={data:{
        msg:{
            type:"wechat",
            tg:"wechat",
            wechat_type:1,
            sender_type:2,
        }
      }
    }
    
    var testJson=JSON.stringify(dataTest);
    console.log(testJson);
      if(body.body.charCodeAt(0) == "123"){
        
        let a = JSON.parse(body.body)
        console.log("JSON.parse(body.body):",a);
   
        
       

        if(typeof(a.data.msg) == "string")
        {
            a.data.msg = JSON.parse(a.data.msg)
        }
        
        console.log(a.data.msg);
        if(a.data.msg.type=='wechat'){
            app.chatWithCustDetail_GetNewMsg(a.data.msg);
            console.log("收到聊天消息");
            return;
        }
        if(a.data.msg.type=='wechat_msg_deleted'){
            app.chatWithCustDetail_DeleteMsg(a.data.msg);
            console.log("收到消息删除通知");
            return;
        }

        if(a.data.msg.type=='mall_csr_msg_record'){
          app.chatwithcrs_GetNewMsg(a.data.msg);
          console.log("收到聊天消息");
          return;
         }
         if(a.data.msg.type=='ding_ke_msg_record'){
          app.chatwithdingke_GetNewMsg(a.data.msg);
          
          // wx.showToast({
          //   title: 'ding_ke_msg_record',
          // })
          console.log(a.data.msg);
          console.log("收到聊天消息");
          return;
         }
        if (a.data.msg.type == 'refresh') {
          app.globalData.RMQRefreshCB(a)
          return;
        }
        if (a.data.tg == "bz" && a.data.msg_id == app.globalData.RMQmsg_id && a.data.msg.text == '部长收到') {
            app.globalData.countDown_minister = false
            app.globalData.cbz = ''
            wx.showToast({
                title: '部长收到',
                icon: 'success',
                duration: 2000
              })
        }
        if (a.data.tg == "fw" && a.data.msg_id == app.globalData.RMQmsg_id && a.data.msg.text == '服务员收到') {
            app.globalData.countDown_waiter = false
            app.globalData.cfw = ''
            wx.showToast({
                title: '服务员收到',
                icon: 'success',
                duration: 2000
              })
        }

        app.globalData.RMQCallBack(a)
      }
    },{'auto-delete':false,'x-message-ttl':30000,exclusive:false});
    var customerId = app.globalData.customerInf.id;
    if (customerId && String(customerId) !== String(userCode)) {
      var dest2 = hj + "qgqc_" + customerId;
      console.log('ATim--额外订阅队列:' + dest2);
      app.globalData.RMQclient.subscribe(dest2, function (body, headers) {
        if(body.body.charCodeAt(0) == "123"){
          let a = JSON.parse(body.body)
          console.log("JSON.parse(body.body):",a)
          if(typeof(a.data.msg) == "string"){
            a.data.msg = JSON.parse(a.data.msg)
          }
          if(a.data.msg.type=='wechat'){
            app.chatWithCustDetail_GetNewMsg(a.data.msg)
            console.log("收到聊天消息")
            return
          }
          if(a.data.msg.type=='wechat_msg_deleted'){
            app.chatWithCustDetail_DeleteMsg(a.data.msg)
            console.log("收到消息删除通知")
            return
          }
          if(a.data.msg.type=='mall_csr_msg_record'){
            app.chatwithcrs_GetNewMsg(a.data.msg)
            console.log("收到客服消息")
            return
          }
          app.globalData.RMQCallBack(a)
        }
      },{'auto-delete':false,'x-message-ttl':30000,exclusive:false})
    }
  })
  app.globalData.RMQclient.debug = !app.globalData.RMQDebug ? '' : function(res){
    console.log(res)
  }
}
function sendRabbitMQMsg(data){
  var app = getApp()
  let msg_id = data.msg_id
  let from_user = data.from_user
  let msg = JSON.stringify(data.msg)
  let table_name = data.table_name
  let table_id = data.table_id
  let tg = data.tg
  let shop_id = data.shop_id
  let call = {
    msg_id: msg_id,
    from_user: from_user,
    to_user: from_user,
    msg: msg,
    table_name: table_name,
    table_id: table_id,
    tg: tg,
    shop_id: shop_id
  }
  wx.request({
    url: tg == 'bz' ? app.globalData.callBz_url : app.globalData.callFw_url,
    data: JSON.stringify(call),
    method:"POST",
    success: function (res) {
      console.log(res);
      if(res.data.result == '成功'){
        data.back({
          data: {
            msg: '发送成功!',
            RMQCallBack: res,
          },
          result: 'success'
        })
      }else{
        data.back({
          data: {
            msg: '发送失败!',
            RMQCallBack: res,
          },
          result: 'fail'
        })
      }
    }
  })
}
module.exports = {
  initSocket: initSocket,
  sendRabbitMQMsg: sendRabbitMQMsg,
}