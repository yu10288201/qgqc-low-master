// pages/shop_manage/pages/chatWithCustDetail/chatWithCustDetail.js
const recorder = wx.getRecorderManager()
const innerAudioContext = wx.createInnerAudioContext()
const app = getApp()
const TIM = require('tim-wx-sdk');

Page({
  /**
   * 页面的初始数据
   */
  data: {
    keyboardType: true,
    keyboardDownClass: 'keyboardNormal',
    keyboardUp: false,
    utilUp: false,
    utilDownClass: 'utilDownNormal',
    cameraBack: true,
    msg: '',
    pageId: 'page_0',
    pageIndex: 1,
    pageSize: 20,
    recordList: [],
    scrollLoading: 0,
    scrollTops: 0,
    startTimestamp:0,
    isLoading:true,//是否正在加载
    isOldLoading:false,//正在获取旧资料
    isNewLoading:false,//正在获取新资料
    isAnchoring: false, // 是否正在执行scroll-into-view锚定，锚定期间屏蔽手动滚动干扰
    playingAudioId: null,     // 当前正在播放的语音消息ID
    isAudioPlaying: false,    // 是否正在播放
    audioCurrentTime: 0,      // 当前播放进度（秒）
    audioPlayDuration: 0,     // 当前音频总时长（秒）
    audioCurrentTimeText: '00:00',  // 格式化后的当前时间
    audioDurationText: '00:00',     // 格式化后的总时长
    menuMsgId: 0,          // 长按选中的消息 id（非0时显示操作菜单）
    menuMsg: null,         // 长按选中的消息对象
    menuStyle: '',         // 操作菜单定位样式（top/left，px）

  },


  /**
   * 生命周期函数--监听页面加载
   */
  onLoad(options) {
    var that=this;
    this.setData({
      custInfo: JSON.parse(options.custInfo),
      customerInf: app.globalData.customerInf
    })
    let sis = wx.getSystemInfoSync()
    let mbbc = wx.getMenuButtonBoundingClientRect()
    this.setData({
      return_out_top: sis.statusBarHeight,
      return_out_height: (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2),
      tabBarHeight: sis.screenHeight - sis.safeArea.bottom,
      pageHeight: sis.safeArea.bottom - (sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)) - 50,
      pageTop: sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)
    })
    that.getOldData();
    // 注册 TIM 消息接收
    that._setupTIMReceive();
    //事件监听
    recorder.onStart(() => {
        console.info('开始录音');
        wx.showLoading({
            title: '录音中...',
          })

      });
      recorder.onPause(() => {
        console.info('暂停录音');
      });
      //结束获取录取文件
      recorder.onStop((res) => {
        console.info('停止录音');
        wx.hideLoading();
        console.info(res); //可以看到录音文件

        //let duration = res.duration;
        var duration=(Date.now() - this.data.startTimestamp)/1000;
        if(duration < 2) {
          wx.showToast({
            title: '录音时间太短!',
            icon: 'none',
            duration: 1500
          })
          return;
        }
        
        if(res&&res.tempFilePath){
            var tempFilePath=res.tempFilePath;
            that.uploadAudio(tempFilePath,duration);
        }
      });

  },
  scroll(e) {
    // 记录当前滚动位置
    this._scrollTop = e.detail.scrollTop;
    // 滚动时关闭长按操作菜单（仿微信）
    if (this.data.menuMsgId != 0) {
      this.closeMsgMenu();
    }
  },
  processTimeDividers(recordList) {
    for (var i = 0; i < recordList.length; i++) {
      var item = recordList[i];
      if (i === 0) {
        item.showTimeDivider = true;
        item.timeDividerLabel = item.create_time ? item.create_time.substring(0, 19) : '';
      } else {
        var prevTime = recordList[i - 1].create_time;
        var currTime = item.create_time;
        if (prevTime && currTime) {
          var prev = new Date(prevTime.replace(/-/g, '/')).getTime();
          var curr = new Date(currTime.replace(/-/g, '/')).getTime();
          if (curr - prev > 300000) {
            item.showTimeDivider = true;
            item.timeDividerLabel = currTime.substring(0, 19);
          } else {
            item.showTimeDivider = false;
          }
        } else {
          item.showTimeDivider = false;
        }
      }
    }
  },
  getOldData(){
    var that=this;
    var isOldLoading=this.data.isOldLoading;
    if(isOldLoading==true){
        // 如果已经在加载中，重置 scrollLoading 避免死锁
        that.setData({ scrollLoading: 0 });
        return;
    }
    //max_id=0 传入服务器后，则会自动设置max_id为int的最大值。
    var max_id=0;
    var recordList = that.data.recordList;
    console.log(recordList,'recordlist')
    if(recordList&&recordList.length>0){
        var last_index=0;
        max_id=recordList[0].id;
    }else{
        recordList=[];
    }
    that.setData({
        isOldLoading:true,
    })
    wx.request({
        url: app.globalData.selectWechatMsgRecord_StaffToCustomer_Old,
      //1   url: 'http://localhost:8080/evaluation/selectWechatMsgRecord_StaffToCustomer_Old',
        data: {
          max_id: max_id,
          page_size: that.data.pageSize,
          customer_id: app.globalData.customerInf.id,
          shop_id: app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id : 0,
          staff_id: that.data.custInfo.customer_id,
        },
        success: res => {
            console.log(res,'res')
          if (res.data.code == 1000) {
            var  resList = res.data.data
            console.log('===== recordList 完整消息列表 =====', JSON.parse(JSON.stringify(resList)));
            console.log('===== res 完整响应 =====', JSON.parse(JSON.stringify(res.data)));

            if(resList&&resList.length>0){
                var newList=resList.concat(recordList);
                that.processTimeDividers(newList);
                var current_page_id="page_"+resList[resList.length-1].id;
                // 先设置数据，再在回调中更新 pageId 和加载状态
                // 关键修复：不再定时清空 pageId，避免 scroll-into-view 被移除时滚动条跳动
                that.setData({
                    recordList: newList,
                }, () => {
                  setTimeout(function(){
                      that.setData({
                          pageId: current_page_id,
                          isOldLoading: false,
                          scrollLoading: 0,
                          isAnchoring: true, // 标记锚定中，scroll 事件会追踪用户是否离开锚点
                      })
                      that._anchorTargetTop = undefined; // 锚点目标位置未知，由 scroll 事件自然追踪
                  }, 300)
                })
                that.chatWithCust_Last(3,that.data.custInfo.customer_id,app.globalData.customerInf.id)
            }else{
                // 没有更多历史数据，锚到顶部占位元素
                setTimeout(function(){
                    that.setData({
                        pageId: "s2",
                        isOldLoading: false,
                        scrollLoading: 0,
                        isAnchoring: true,
                    })
                    that._anchorTargetTop = undefined;
                }, 300)
            }
          } else {
            that.setData({
                isOldLoading: false,
                scrollLoading: 0,
            })
            wx.showModal({
              title: '提示',
              content: '异常'+res.data.result,
              showCancel: false,
            })
          }
        },
        fail: res => {
            that.setData({
                isOldLoading:false,
                scrollLoading: 0,
            })
            wx.showModal({
                title: '提示',
                content: '网络异常',
                showCancel: false,
            })
        }
      })
  },
  getNewData(){
    var that=this;
    //max_id=0 传入服务器后，则会自动设置max_id为int的最大值。
    var min_id=0;
    var recordList = that.data.recordList;
    if(recordList&&recordList.length>0){
        var last_index=recordList.length-1;
        min_id=recordList[last_index].id;
    }else{
        recordList=[];
    }
    wx.request({
        url: app.globalData.selectWechatMsgRecord_StaffToCustomer_New,
      //   url: 'http://localhost:8080/evaluation/selectWechatMsgRecord_StaffToCustomer_Old',
        data: {
          min_id: min_id,
          page_size: that.data.pageSize,
          customer_id: app.globalData.customerInf.id,
          shop_id: app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id : 0,
          staff_id: that.data.custInfo.customer_id,
        },
        success: res => {
          if (res.data.code == 1000) {
            var  resList = res.data.data
            if(resList&&resList.length>0){
                var newList=recordList.concat(resList);
                that.processTimeDividers(newList);
                that.setData({
                    recordList: newList,
                })
                var current_page_id="page_"+resList[resList.length-1].id;
                setTimeout(function(){
                    that.setData({
                        pageId: current_page_id,
                        isAnchoring: true,
                    })
                    that._anchorTargetTop = undefined;
                  },300)
            }
            that.chatWithCust_Last(3,that.data.custInfo.customer_id,app.globalData.customerInf.id)
          } else {
            wx.showModal({
              title: '提示',
              content: '异常'+res.data.result,
              showCancel: false,
            })
          }
        },
        fail: res => {
            that.setData({
                isOldLoading:false,
            })
            wx.showModal({
                title: '提示',
                content: '网络异常',
                showCancel: false,
            })
            that.setData({
                scrollLoading: 0,
            })
        }
      })
  },
  scrollToUpper:function(e){
    console.log("scroll-view 拉取到最顶部")
    var that=this;
    // 防抖：如果正在加载旧数据，忽略重复触发
    if (that.data.isOldLoading || that.data.scrollLoading == 1) {
      console.log("正在加载中，忽略重复触发");
      return;
    }
    that.setData({ scrollLoading: 1 });
    this.getOldData();
  },
  // 发送
  addSendRecord(e) {
    let that = this
    let msg = e.detail.value
    if (!msg) {
      return
    }
    that.sendMsgExec(1,msg);
  },
  btnSendRecord(e) {
    let that = this
    var msg=this.data.msg;
    if (!msg) {
      return
    }
    that.sendMsgExec(1,msg);
    return;
  },
  sendMsgExec(msg_type,msg,duration){
    var that=this;
    var wechat_type=3;
    var shop_id=that.data.custInfo.shopId ? that.data.custInfo.shop_id : app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id :  0;
    var sender_id=app.globalData.customerInf.id;
    var receiver_id=that.data.custInfo.customer_id;
    //msg_type 消息类型 1-文字 2-图片 3-语音 4-视频
    //msg 消息内容
    //wechat_type 聊天类型： 1-店员->客户 2-客户->店员 3-客户->客户
    var data={
      shop_id: shop_id,
      msg_type: msg_type,
      duration:duration,
      msg: msg,
      wechat_type: wechat_type,
      sender_id: sender_id,
      receiver_id: receiver_id,
    };
    wx.showLoading({
      title: '发送中',
    })
    wx.request({
      url: app.globalData.insertWechatMsgRecord,
      // url: 'http://localhost:8080/evaluation/insertWechatMsgRecord',
      method: 'POST',
      data: data,
      success: res => {
        wx.hideLoading();
        that.getNewData();
        if (res.data.code == 1000) {
            if(msg_type==1){
                that.setData(
                    {
                        msg:'',
                    }
                )
            }
            that.sendRabbitMqMsg(wechat_type,shop_id,sender_id,receiver_id);
            // 同步走 TIM 发送（对方在线时秒收）
            that._sendTIMText(msg);
        } else {
          wx.showModal({
            title: '提示',
            content: '发送失败',
            showCancel: false
          })
          
        }
      },
      fail: res => {
        wx.hideLoading();
        wx.showModal({
          title: '提示',
          content: '发送失败',
          showCancel: false
        })
        
      }
    })
  },
  sendRabbitMqMsg(wechat_type,shop_id,sender_id,receiver_id){

    var that=this;
    //var wechat_type=3;

    //var shop_id=that.data.custInfo.shopId ? that.data.custInfo.shop_id : app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id :  0;
    //var sender_id=app.globalData.customerInf.id;
    //var receiver_id=that.data.custInfo.customer_id;
 
    var msgObj={
        data:{
            msg:{
                type: "wechat",
                tg: "wechat",
                shop_id: shop_id,
                wechat_type: wechat_type,
                sender_id: sender_id,
                receiver_id: receiver_id,
            }
        }
    }

    var msgJson=JSON.stringify(msgObj);
    var data={
        task_queue_names:app.globalData.hj + "_qgqc_" + receiver_id,
        msg:msgJson,
    }
    wx.request({
      url: app.globalData.SendRabbitMqMsg,
      method: 'POST',
      data: data,
      success: res => {
        console.log(res)
      },
      fail: res => {
       
      }
    })
  },
  changeKeyboardType() {
    this.setData({
      keyboardType: !this.data.keyboardType,
      utilUp: false,
    })
  },
  recordStart(e) {
    console.log(e)
    this.data.startTimestamp = Date.now();
    const options = {
        duration: 600000,//指定录音的时长，单位 ms，最大为10分钟（600000），默认为1分钟（60000）
        sampleRate: 16000,//采样率
        numberOfChannels: 1,//录音通道数
        encodeBitRate: 96000,//编码码率
        format: 'mp3',//音频格式，有效值 aac/mp3
        frameSize: 50,//指定帧大小，单位 KB
      }
    recorder.start(options);
  
  },
  recordEnd(e) {
      
    recorder.stop();
    
  },
  getKeyboardHeight(e) {
    if (this.data.keyboardUp || e.detail.height == 0) return
    console.log(e)
    this.setData({
      keyboardHeight: e.detail.height,
    }, () => {
      this.setData({
        keyboardUp: true,
        utilUp: false,
        keyboardDownClass: 'keyboardDown'
      })
      // 键盘弹出后强制 scroll-into-view 滚动到底部，防止遮挡聊天记录
      var that = this
      var list = this.data.recordList
      var lastId = (list && list.length > 0) ? 'page_' + list[list.length - 1].id : ''
      that.setData({ pageId: '' })
      if (lastId) {
        setTimeout(function () {
          that.setData({ pageId: lastId })
        }, 250)
      }
    })
  },

  showKeyboardDown(e) {
    console.log("showKeyboardDown")
    console.log(e)
    this.setData({
      keyboardUp: false,
      keyboardHeight: this.data.utilUp ? '200' : this.data.keyboardHeight,
      utilUp: this.data.utilUp ? true : false,
      utilDownClass: 'utilDown',
      keyboardDownClass: 'keyboardDown'
    })
  },
  utilChange(e) {
    console.log(e)
    var turningOn = !this.data.utilUp
    this.setData({
      utilUp: turningOn,
      keyboardHeight: this.data.utilUp ? '200' : '',
      utilDownClass: 'utilDown',
      keyboardDownClass: 'keyboardDown'
    })
    // 弹窗弹出后，先清 pageId 再在过渡完成后设回，强制触发 scroll-into-view
    if (turningOn) {
      var that = this
      var list = this.data.recordList
      var lastId = (list && list.length > 0) ? 'page_' + list[list.length - 1].id : ''
      that.setData({ pageId: '' })
      if (lastId) {
        setTimeout(function () {
          that.setData({ pageId: lastId })
        }, 250)
      }
    }
  },

  returnBack() {
    wx.navigateBack({
      delta: 0,
    })
  },

  chooseMedia(e) {
    let that=this;
    let image = e.currentTarget.dataset.id == 0
    wx.chooseMedia({
      count: image ? 9 : 1,
      mediaType: image ? ['image'] : ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 30,
      camera: 'back',
      success: res => {

        console.log(res);

        if(res.tempFiles){
          if(res.tempFiles.length==0){
              console.log("选择了0个文件")
          }else{
            for(var i=0; i<res.tempFiles.length; i++){
              var filePath=res.tempFiles[i].tempFilePath;
              console.log(res.tempFiles[i].tempFilePath);
              console.log(res.tempFiles[i].size);
              if(image){
                //图片上传
                that.uploadImage(filePath);
              }else{
                //视频上传
                that.uploadVideo(filePath);
              }
            }
          }
        }
        console.log(res.tempFiles.tempFilePath)
        console.log(res.tempFiles.size)


      }
    })
  },
  uploadImage(filePath) {
    let that = this
      wx.uploadFile({
        filePath: filePath,
        name: 'file',
        url: app.globalData.UploadFile,
        formData: {
          oldUrl: '',
        },
        success: res => {
          console.log(res);
          let a = JSON.parse(res.data);
          if(a.object){
            if(a.object.length>10){
              that.setData({ utilUp: false });
              that.sendMsgExec(2,a.object,0);
            }
          }
        },
      })

  },
  uploadVideo(filePath, isImage) {
    let that = this
      wx.uploadFile({
        filePath: filePath,
        name: 'file',
        url: app.globalData.UploadFile,
        formData: {
          oldUrl: '',
        },
        success: res => {
          let a = JSON.parse(res.data);
          if(a.object){
            if(a.object.length>10){
              that.setData({ utilUp: false });
              that.sendMsgExec(4,a.object,0);
            }
          }
        },
      })

  },
  uploadAudio(filePath,duration) {
    let that = this
      wx.uploadFile({
        filePath: filePath,
        name: 'file',
        url: app.globalData.UploadFile,
        formData: {
          oldUrl: '',
        },
        success: res => {
          let a = JSON.parse(res.data);
          if(a.object){
            if(a.object.length>10){
              that.sendMsgExec(3,a.object,duration);
            }
          }          
        },
      })
    
  },
  showBigPhoto: function (e) {
    console.log(e);
    var arry = []
    var img = e.currentTarget.dataset.bigimage
    img = img.replace('\r\n', '').trim()
    arry.push(img)
    wx.previewImage({
      urls: arry,
      success: function (res) {}
    })
  },

  // ============================================================
  // 长按消息操作（仿微信）：复制 / 转发 / 删除
  // ============================================================

  // 长按消息气泡：仿微信，在气泡上方横向弹出操作菜单（文字消息有"复制"，图片/语音/视频不提供）
  onMsgLongPress(e) {
    var item = e.currentTarget.dataset.item;
    if (!item) return;
    var that = this;
    var sis = wx.getSystemInfoSync();
    var px = sis.windowWidth / 750;
    // 菜单尺寸估算（宽约 360rpx、高约 90rpx），按最大值估算避免右侧溢出
    var menuW = 360 * px;
    var menuH = 90 * px;
    wx.createSelectorQuery()
      .select('#msgBubble_' + item.id)
      .boundingClientRect(function (rect) {
        if (!rect) return;
        // 优先放在气泡上方，顶部空间不足则放在下方（仿微信）
        var top = rect.top - menuH - 10;
        if (top < 60) {
          top = rect.bottom + 10;
        }
        // 水平居中于气泡本体，并做边界收敛
        var left = rect.left + (rect.width - menuW) / 2;
        if (left < 10) left = 10;
        if (left + menuW > sis.windowWidth - 10) {
          left = sis.windowWidth - menuW - 10;
        }
        that.setData({
          menuMsgId: item.id,
          menuMsg: item,
          menuStyle: 'top:' + top + 'px;left:' + left + 'px;',
        });
      })
      .exec();
  },

  // 关闭长按操作菜单
  closeMsgMenu() {
    if (this.data.menuMsgId == 0) return;
    this.setData({ menuMsgId: 0, menuMsg: null, menuStyle: '' });
  },

  // 点击操作菜单项：复制 / 转发 / 删除
  onMenuAction(e) {
    var action = e.currentTarget.dataset.action;
    var item = this.data.menuMsg;
    this.closeMsgMenu();
    if (!item) return;
    if (action === 'copy') {
      this.copyMsg(item);
    } else if (action === 'forward') {
      this.forwardMsg(item);
    } else if (action === 'delete') {
      this.deleteMsg(item);
    }
  },

  // 复制（仅文字消息内容）
  copyMsg(item) {
    if (!item || !item.msg) return;
    wx.setClipboardData({
      data: item.msg,
      success: function () {
        wx.showToast({ title: '已复制', icon: 'none' });
      }
    });
  },

  // 转发：携带消息跳转"选择聊天"页面
  forwardMsg(item) {
    if (!item || !item.msg) return;
    app.globalData.forwardMsg = {
      msg: item.msg,
      msg_type: item.msg_type,
      duration: item.duration || 0,
    };
    wx.navigateTo({
      url: '/pages/module_others/pages/forwardMsg/forwardMsg',
    });
  },

  // 删除（仿微信）：后端记录删除标记，本地即时移除。
  // 自己发送的消息→双方都删除（对方也看不到，推送通知对方实时移除）；
  // 对方发送的消息→仅自己删除（对方仍可见）。
  deleteMsg(item) {
    var that = this;
    var customer_id = app.globalData.customerInf ? app.globalData.customerInf.id : 0;
    if (!item || !item.id || !customer_id) return;
    wx.showLoading({ title: '删除中' });
    // 后端用 @RequestParam 接收，参数需放 URL（POST body 是 JSON 绑定不到）
    var deleteUrl = app.globalData.deleteWechatMsgRecord + '?msg_id=' + item.id + '&customer_id=' + customer_id;
    wx.request({
      url: deleteUrl,
      method: 'POST',
      success: function (res) {
        wx.hideLoading();
        if (res.data && res.data.code == 1000) {
          that.removeDeletedMsg(item.id);
          // 删除自己发送的消息：推送删除事件，对方打开的聊天页实时移除该消息
          if (item.sender_id == customer_id && item.receiver_id > 0) {
            that.sendMsgDeleted(item.id, item.wechat_type || 3, item.shop_id || 0, item.sender_id, item.receiver_id);
          }
          wx.showToast({ title: '已删除', icon: 'none' });
        } else {
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      },
      fail: function () {
        wx.hideLoading();
        wx.showToast({ title: '删除失败', icon: 'none' });
      }
    });
  },

  // 本地移除一条消息（删除成功后 / 收到对方删除推送时共用），并处理正在播放的语音
  removeDeletedMsg(msgId) {
    var that = this;
    if (!msgId) return;
    var recordList = that.data.recordList;
    var exists = false;
    for (var i = 0; i < recordList.length; i++) {
      if (recordList[i].id === msgId) { exists = true; break; }
    }
    if (!exists) return;
    // 若移除的是正在播放的语音，停止播放并复位
    if (that.data.playingAudioId === msgId) {
      innerAudioContext.stop();
      that.setData({
        playingAudioId: null,
        isAudioPlaying: false,
        audioCurrentTime: 0,
        audioPlayDuration: 0,
        audioCurrentTimeText: '00:00',
        audioDurationText: '00:00',
      });
    }
    var newList = recordList.filter(function (it) {
      return it.id !== msgId;
    });
    that.processTimeDividers(newList);
    that.setData({ recordList: newList });
  },

  // 推送"消息已删除"事件给接收方（删除自己发送的消息时调用），复用发送消息的 RMQ 通道
  sendMsgDeleted(msg_id, wechat_type, shop_id, sender_id, receiver_id) {
    var msgObj = {
      data: {
        msg: {
          type: 'wechat_msg_deleted',
          tg: 'wechat',
          msg_id: msg_id,
          wechat_type: wechat_type,
          shop_id: shop_id,
          sender_id: sender_id,
          receiver_id: receiver_id,
        }
      }
    };
    var msgJson = JSON.stringify(msgObj);
    var data = {
      task_queue_names: app.globalData.hj + "_qgqc_" + receiver_id,
      msg: msgJson,
    };
    wx.request({
      url: app.globalData.SendRabbitMqMsg,
      method: 'POST',
      data: data,
      success: function (res) {
        console.log('删除事件推送成功', res);
      },
      fail: function (res) {
        console.log('删除事件推送失败', res);
      }
    });
  },

  // 格式化秒数为 mm:ss
  formatAudioTime: function(seconds) {
    if (!seconds || isNaN(seconds)) return '00:00';
    var m = Math.floor(seconds / 60);
    var s = Math.floor(seconds % 60);
    return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
  },

  // 滑块拖动结束，跳转到指定位置
  onSliderChange: function(e) {
    var newTime = e.detail.value;
    innerAudioContext.seek(newTime);
    // seek 可能暂停播放，延迟恢复
    if (this.data.isAudioPlaying) {
      var that = this;
      setTimeout(function() { innerAudioContext.play(); }, 100);
    }
    this.setData({
      audioCurrentTime: newTime,
      audioCurrentTimeText: this.formatAudioTime(newTime),
    });
  },

  // 滑块拖动中，实时更新显示，并记录待定 seek 位置
  onSliderChanging: function(e) {
    var newTime = e.detail.value;
    this.setData({
      audioCurrentTime: newTime,
      audioCurrentTimeText: this.formatAudioTime(newTime),
      _pendingSeek: newTime,
    });
  },

  playAudio: function(e) {
    console.log("playAudio")
    console.log(e)
    var that = this;
    var item = e.currentTarget.dataset.item;
    console.log(item)

    if (!item || !item.msg) return;

    // 如果点击的是正在播放的音频 → 暂停/恢复
    if (this.data.playingAudioId === item.id) {
      if (innerAudioContext.paused) {
        innerAudioContext.play();
      } else {
        innerAudioContext.pause();
      }
      return;
    }

    // 切换到新音频：清除旧监听器，设 src 会自动停旧播新
    innerAudioContext.offTimeUpdate();
    innerAudioContext.offEnded();
    innerAudioContext.offStop();
    innerAudioContext.offPlay();
    innerAudioContext.offPause();
    innerAudioContext.offError();

    var duration = item.duration || 0;
    // 如果之前有过进度拖动记录（同一条语音），保留该进度
    var pendingSeek = this.data._pendingSeek || 0;
    this.setData({
      playingAudioId: item.id,
      isAudioPlaying: true,
      audioCurrentTime: pendingSeek,
      audioPlayDuration: duration,
      audioCurrentTimeText: this.formatAudioTime(pendingSeek),
      audioDurationText: this.formatAudioTime(duration),
      _pendingSeek: 0, // 消费掉
    });

    // 先注册监听器，再设 src 和 autoplay，防止事件漏收
    innerAudioContext.onTimeUpdate(function() {
      if (that.data.playingAudioId !== item.id) return;
      var currentTime = innerAudioContext.currentTime || 0;
      var dur = innerAudioContext.duration || duration;
      that.setData({
        audioCurrentTime: currentTime,
        audioPlayDuration: dur,
        audioCurrentTimeText: that.formatAudioTime(currentTime),
        audioDurationText: that.formatAudioTime(dur),
      });
    });

    // 播放结束
    innerAudioContext.onEnded(function() {
      if (that.data.playingAudioId !== item.id) return;
      that.setData({
        isAudioPlaying: false,
        audioCurrentTime: 0,
        audioCurrentTimeText: '00:00',
      });
    });

    // 播放被停止
    innerAudioContext.onStop(function() {
      if (that.data.playingAudioId !== item.id) return;
      that.setData({
        isAudioPlaying: false,
        audioCurrentTime: 0,
        audioCurrentTimeText: '00:00',
      });
    });

    // onPlay 时执行待定的 seek
    innerAudioContext.onPlay(function() {
      console.log('开始播放');
      that.setData({ isAudioPlaying: true });
      if (pendingSeek > 0) {
        innerAudioContext.seek(pendingSeek);
      }
    });

    innerAudioContext.onPause(function() {
      that.setData({ isAudioPlaying: false });
    });

    innerAudioContext.onError(function(res) {
      console.log(res.errMsg);
      console.log(res.errCode);
    });

    innerAudioContext.src = item.msg;
    innerAudioContext.autoplay = true;
  },
  chatWithCust_Last(wechat_type,sender_id,receiver_id){
    try {
        console.log("chatWithCust_Last");
        let pages = getCurrentPages(); //获取当前界面的所有信息
        console.log(pages);
        
        if(pages.length<2){
          return;
        }
        console.log("chatWithCust_Last1");
        let prePage = pages[pages.length - 2];
      
   
        console.log("chatWithCust_Last2");

        //订单详情界面必须有这个函数
       
        //确保是订单详情界面的路径
        if(prePage){
            if(prePage.route){
                if(prePage.route.indexOf('pages/chatWithCust/chatWithCust')>=0){
                  console.log("查找到聊天列表界面")
                  prePage.selectWechatMsgRecord_Last(wechat_type,sender_id,receiver_id);
                }
            }
        }
       
       

    } catch (error) {
        console.log("chatWithCustDetail_GetNewMsg err");
        console.log(error)
    }
},

  // ============================================================
  // TIM 即时通信 - 接收与发送
  // ============================================================

  // 注册 TIM 新消息监听
  _setupTIMReceive() {
      var that = this;
      var tim = app.globalData.TIM_instance;
      if (!tim) {
          console.warn('⚠️ TIM: 实例不存在，无法注册消息监听');
          return;
      }
      // 注册 TIM 回调：处理当前聊天，同时转发给列表页
      app.globalData.TIM_onMessageReceived = function (newMessages) {
          console.log('📨 chatWithCustDetail: TIM 收到 ' + newMessages.length + ' 条新消息');
          var custID = String(that.data.custInfo.customer_id);
          var matchedCurrent = false;
          for (var i = 0; i < newMessages.length; i++) {
              var msg = newMessages[i];
              if (msg.from === custID || msg.to === custID) {
                  console.log('   → 匹配当前会话，刷新消息');
                  that.getNewData();
                  matchedCurrent = true;
                  break;
              }
          }
          // 无论是否匹配当前聊天，都通知列表页刷新（列表的 TIM 回调已被本页覆盖）
          var pages = getCurrentPages();
          for (var j = 0; j < pages.length; j++) {
              var p = pages[j];
              if (p && p.route && p.route.indexOf('pages/chatWithCust/chatWithCust') >= 0) {
                  p.initMsg(true);
                  // 同步刷新最新消息记录
                  if (newMessages.length > 0) {
                      var firstMsg = newMessages[0];
                      p.selectWechatMsgRecord_Last('C2C', firstMsg.from, firstMsg.to);
                  }
              }
          }
          app.notifyNewMessage();
      };
      console.log('✅ TIM: chatWithCustDetail 消息监听已注册');
  },

  // 通过 TIM 发文本消息（与后端接口并发）
  _sendTIMText(text) {
      var that = this;
      var tim = app.globalData.TIM_instance;
      if (!tim || !app.globalData.TIM_ready) {
          console.log('⏳ TIM: 未就绪，跳过 TIM 发送');
          return;
      }
      // 防御校验：确保接收方 ID 有效
      var rawReceiverID = that.data.custInfo && that.data.custInfo.customer_id;
      if (!rawReceiverID && rawReceiverID !== 0) {
          console.error('❌ TIM: receiverID 为空，custInfo:', JSON.stringify(that.data.custInfo));
          return;
      }
      var receiverID = String(rawReceiverID);
      // TIM userID 仅允许字母、数字、下划线、连字符、点号，且长度 1-32 字节
      if (!/^[a-zA-Z0-9_.-]{1,32}$/.test(receiverID)) {
          console.error('❌ TIM: receiverID 格式不合法 →', receiverID);
          return;
      }
      // 检查发送方（自己）的 userID 是否有效
      var senderID = app.globalData.TIM_userID;
      if (!senderID || !/^[a-zA-Z0-9_.-]{1,32}$/.test(String(senderID))) {
          console.error('❌ TIM: senderID 无效 →', senderID);
          return;
      }
      console.log('📤 TIM: 准备发送 → sender:', senderID, 'receiver:', receiverID);
      var message = tim.createTextMessage({
          to: receiverID,
          conversationType: TIM.TYPES.CONV_C2C,
          payload: { text: text }
      });
      tim.sendMessage(message)
          .then(function (res) {
              console.log('✅ TIM: 同步发送成功 →', receiverID);
          })
          .catch(function (err) {
              // 20003 常见于对方未注册 TIM（未登录过小程序），消息已通过后端 API 落库
              if (err.code === 20003) {
                  console.warn('⚠️ TIM: 发送被拒绝(20003)，可能对方未登录过IM → receiver:', receiverID);
              } else {
                  console.error('❌ TIM: 同步发送失败', err);
              }
          });
  },


  /**
   * 生命周期函数--监听页面初次渲染完成
   */
  onReady() {

  },

  /**
   * 生命周期函数--监听页面显示
   */
  onShow() {
    var that = this;
    // 同步刷新列表页
    var pages = getCurrentPages();
    if (pages.length > 1) {
      var prePage = pages[pages.length - 2];
      if (prePage && prePage.route && prePage.route.indexOf('pages/chatWithCust/chatWithCust') >= 0) {
        prePage.selectWechatMsgRecord_Last(3, that.data.custInfo.customer_id, app.globalData.customerInf.id);
      }
    }
  },

  /**
   * 生命周期函数--监听页面隐藏
   */
  onHide() {
  },

  /**
   * 生命周期函数--监听页面卸载
   */
  onUnload() {
    innerAudioContext.stop();
    innerAudioContext.offTimeUpdate();
    innerAudioContext.offEnded();
    innerAudioContext.offStop();
    innerAudioContext.offPlay();
    innerAudioContext.offPause();
    innerAudioContext.offError();
    // 清理 TIM 回调（回到列表页时列表页会重新注册）
    if (app.globalData.TIM_onMessageReceived) {
        app.globalData.TIM_onMessageReceived = null;
        console.log('🧹 TIM: chatWithCustDetail 消息监听已清理');
    }
  },

  /**
   * 页面相关事件处理函数--监听用户下拉动作
   */
  onPullDownRefresh() {

  },

  /**
   * 页面上拉触底事件的处理函数
   */
  onReachBottom() {

  },

  /**
   * 用户点击右上角分享
   */
  onShareAppMessage() {

  }
})