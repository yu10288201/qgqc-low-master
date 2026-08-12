// pages/module_others/pages/customerService/customerService.js
// 客服对话记录页（真实收发，无店铺概念）
//
// 【数据源】交友客服消息（qiaoxin 后端 /qiaoxin/csMsg/*，表 cs_msg_record，无 shop_id）
//   发消息：POST  /qiaoxin/csMsg/send       sender_role=1（乔信用户）
//   读更旧：GET   /qiaoxin/csMsg/history?customer_id=&max_id=&page_size=
//   读更新：GET   /qiaoxin/csMsg/getNew?customer_id=&min_id=&page_size=
//   客服名单：GET /qiaoxin/csMsg/staff        （用于对客服做 TIM 实时推送）
//   实时：腾讯云 IM（乔信同款）→ staff_{客服id} 群发文字（实时 nudge）
//
// 会话按 customer_id 聚合：用户与所有客服共享同一条时间线（群聊式）
// sender_role=1 用户消息（右侧"我"）；sender_role=2 客服消息（左侧）
const recorder = wx.getRecorderManager()
const innerAudioContext = wx.createInnerAudioContext()
const app = getApp()

Page({
  data: {
    pageSize: 20,
    recordList: [],
    pageId: 's1',          // scroll-into-view 锚定目标
    scrollLoading: 0,
    isOldLoading: false,
    hasMoreOld: true,
    pageTop: 0,
    pageHeight: 0,
    return_out_top: 0,
    return_out_height: 0,
    tabBarHeight: 0,
    customerInf: {},
    staffList: [],         // 客服名单（用于 TIM 实时推送）
    keyboardType: true,
    keyboardDownClass: 'keyboardNormal',
    keyboardUp: false,
    utilUp: false,
    utilDownClass: 'utilDownNormal',
    keyboardHeight: 0,
    msg: '',
    scrollTops: 0,
    startTimestamp: 0,
    playingAudioId: null,     // 当前正在播放的语音消息ID
    isAudioPlaying: false,
    audioCurrentTime: 0,
    audioPlayDuration: 0,
    audioCurrentTimeText: '00:00',
    audioDurationText: '00:00',
    _pendingSeek: 0,
  },

  onLoad(options) {
    var that = this
    let sis = wx.getSystemInfoSync()
    let mbbc = wx.getMenuButtonBoundingClientRect()
    this.setData({
      return_out_top: sis.statusBarHeight,
      return_out_height: (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2),
      tabBarHeight: sis.screenHeight - sis.safeArea.bottom,
      pageHeight: sis.safeArea.bottom - (sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)) - 50,
      pageTop: sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2),
      customerInf: app.globalData.customerInf || {},
    })
    console.log('customerService onLoad: customerInf =', app.globalData.customerInf ? JSON.stringify(app.globalData.customerInf) : '空')
    this.getOldData()
    this.loadStaffList()
    // 腾讯云 IM：注册客服回复的实时刷新（若 TIM 未初始化则兜底初始化，对齐乔信好友聊天）
    if (!app.globalData.TIM_instance) {
      console.log('⏳ TIM: 实例不存在，触发初始化...')
      app.initTIMSDK()
    }
    this._setupTIMReceive()
    // 录音监听
    recorder.onStart(() => {
      console.info('开始录音');
      wx.showLoading({ title: '录音中...' })
    });
    recorder.onPause(() => {
      console.info('暂停录音');
    });
    recorder.onStop((res) => {
      console.info('停止录音');
      wx.hideLoading();
      var duration = (Date.now() - this.data.startTimestamp) / 1000;
      if (duration < 2) {
        wx.showToast({ title: '录音时间太短!', icon: 'none', duration: 1500 })
        return;
      }
      if (res && res.tempFilePath) {
        that.uploadAudio(res.tempFilePath, duration);
      }
    });
  },

  scroll(e) {
    this._scrollTop = e.detail.scrollTop;
  },

  // 标记消息归属：sender_role=1 用户（右侧"我"），sender_role=2 客服（左侧）
  markIsSelf(recordList) {
    if (!Array.isArray(recordList)) return []
    for (var i = 0; i < recordList.length; i++) {
      recordList[i]._isSelf = recordList[i].sender_role == 1
      if (!recordList[i].sender_name) {
        recordList[i].sender_name = recordList[i].sender_role == 1
          ? ((app.globalData.customerInf && app.globalData.customerInf.name) || '')
          : '客服'
      }
    }
    return recordList
  },

  // 计算时间分隔线：相邻两条超过 5 分钟显示一次
  processTimeDividers(recordList) {
    for (var i = 0; i < recordList.length; i++) {
      var item = recordList[i]
      if (i === 0) {
        item.showTimeDivider = true
        item.timeDividerLabel = item.create_time ? item.create_time.substring(0, 19) : ''
      } else {
        var prevTime = recordList[i - 1].create_time
        var currTime = item.create_time
        if (prevTime && currTime) {
          var prev = new Date(prevTime.replace(/-/g, '/')).getTime()
          var curr = new Date(currTime.replace(/-/g, '/')).getTime()
          if (curr - prev > 300000) {
            item.showTimeDivider = true
            item.timeDividerLabel = currTime.substring(0, 19)
          } else {
            item.showTimeDivider = false
          }
        } else {
          item.showTimeDivider = false
        }
      }
    }
    return recordList
  },

  // 按 id 去重（保留先出现的元素），防止并发请求把同一批消息拼两遍
  dedupeById(arr) {
    var seen = {}
    var result = []
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i]
      var id = item && item.id
      if (id === undefined || id === null || !seen[id]) {
        seen[id] = true
        result.push(item)
      }
    }
    return result
  },

  // 发送成功后刷新：空会话走 getOldData 拉最新，非空走 getNewData 增量
  refreshAfterSend() {
    if (!this.data.recordList || this.data.recordList.length === 0) {
      this.getOldData()
    } else {
      this.getNewData()
    }
  },

  // 获取更旧消息（进入页面 / 上滑到顶部时触发）
  getOldData() {
    if (this.data.isOldLoading) {
      this.setData({ scrollLoading: 0 })
      return
    }
    var that = this
    var recordList = that.data.recordList || []
    var max_id = 0
    if (recordList.length > 0) {
      max_id = recordList[0].id
    }
    this.setData({ isOldLoading: true })
    wx.request({
      url: app.globalData.csMsgHistory,
      data: {
        customer_id: app.globalData.customerInf.id,
        max_id: max_id,
        page_size: that.data.pageSize,
      },
      method: 'GET',
      success: res => {
        that.setData({ isOldLoading: false, scrollLoading: 0 })
        if (res.data.code == 1000) {
          var resList = that.markIsSelf(res.data.data || [])
          if (resList.length > 0) {
            // 与当前列表按 id 去重，避免首次加载时与 getNewData 竞态重复
            var newList = that.dedupeById(resList.concat(that.data.recordList || []))
            that.processTimeDividers(newList)
            var current_page_id = 'page_' + resList[resList.length - 1].id
            // 先渲染列表，再在回调里定位，保证 scroll-into-view 能命中最新消息
            that.setData({ recordList: newList }, function () {
              setTimeout(function () {
                that.setData({ pageId: current_page_id })
              }, 300)
            })
          } else {
            that.setData({ hasMoreOld: false })
            setTimeout(function () {
              that.setData({ pageId: 's2' })
            }, 300)
          }
        } else {
          wx.showToast({ title: res.data.result || '加载失败', icon: 'none' })
        }
      },
      fail: err => {
        console.log('客服记录加载失败', err)
        that.setData({ isOldLoading: false, scrollLoading: 0 })
      },
    })
  },

  // 获取更新消息（页面重新显示时增量刷新）
  getNewData() {
    var that = this
    var recordList = that.data.recordList || []
    // 首次进入页面时由 getOldData 负责拉取最新，这里跳过，避免与 getOldData 竞态重复/错序
    if (recordList.length === 0) {
      return
    }
    var min_id = recordList[recordList.length - 1].id
    wx.request({
      url: app.globalData.csMsgGetNew,
      data: {
        customer_id: app.globalData.customerInf.id,
        min_id: min_id,
        page_size: that.data.pageSize,
      },
      method: 'GET',
      success: res => {
        if (res.data.code == 1000) {
          var resList = that.markIsSelf(res.data.data || [])
          if (resList.length > 0) {
            // 以当前最新列表为准（不在闭包里拼旧数据），按 id 去重
            var newList = that.dedupeById((that.data.recordList || []).concat(resList))
            that.processTimeDividers(newList)
            var current_page_id = 'page_' + newList[newList.length - 1].id
            that.setData({ recordList: newList }, function () {
              setTimeout(function () {
                that.setData({ pageId: current_page_id })
              }, 300)
            })
          }
        }
      },
      fail: err => {
        console.log('客服新消息刷新失败', err)
      },
    })
  },

  scrollToUpper(e) {
    if (this.data.isOldLoading || this.data.scrollLoading == 1 || !this.data.hasMoreOld) return
    this.setData({ scrollLoading: 1 })
    this.getOldData()
  },

  // 锚定到指定消息（id=0 时锚到顶部占位元素 s2）
  _anchorTo(id) {
    var that = this
    that.setData({ pageId: '' })
    setTimeout(function () {
      that.setData({ pageId: id ? 'page_' + id : 's2' })
    }, 250)
  },

  // 客服名单（用于发消息后对客服做 TIM 实时推送）
  loadStaffList() {
    var that = this
    wx.request({
      url: app.globalData.csMsgStaff,
      method: 'GET',
      success: res => {
        if (res.data.code == 1000) {
          that.setData({
            staffList: res.data.data || [],
          })
        }
      },
      fail: err => {
        console.log('loadStaffList fail', err)
      },
    })
  },

  // ============================================================
  // 消息发送（cs_msg_record，用户视角）
  // ============================================================
  addSendRecord(e) {
    let that = this
    let msg = e.detail.value
    if (!msg) return
    that.sendMsgExec(1, msg)
  },

  btnSendRecord(e) {
    let that = this
    var msg = this.data.msg
    if (!msg) return
    that.sendMsgExec(1, msg)
  },

  sendMsgExec(msg_type, msg, duration) {
    var that = this
    var customerInf = app.globalData.customerInf || {}

    // msg_type 消息类型 1-文字 2-图片 3-语音 4-视频
    var data = {
      customer_id: customerInf.id,
      sender_id: customerInf.id,
      sender_role: 1,
      sender_name: customerInf.name || '',
      sender_avatar_url: customerInf.avatarUrl || customerInf.avatar_url || '',
      msg_type: msg_type,
      msg: msg,
      duration: duration || 0,
    }
    console.log('customerService 发送参数:', JSON.stringify(data))
    console.log('customerService 发送接口:', app.globalData.csMsgSend)
    wx.showLoading({ title: '发送中' })
    wx.request({
      url: app.globalData.csMsgSend,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: data,
      success: res => {
        wx.hideLoading()
        that.refreshAfterSend()
        if (res.data.code == 1000) {
          if (msg_type == 1) {
            that.setData({ msg: '' })
          }
          // 腾讯云 IM 实时 nudge：任意消息类型都发给每个客服（staff_客服id），客服端收到后刷新
          that._sendTIMText(msg)
        } else {
          wx.showModal({ title: '提示', content: res.data.result || '发送失败', showCancel: false })
        }
      },
      fail: res => {
        console.error('customerService send 网络失败:', res)
        wx.hideLoading()
        wx.showModal({ title: '提示', content: '发送失败', showCancel: false })
      },
    })
  },

  // 通过腾讯云 IM 发文本消息给所有客服（实时 nudge）
  _sendTIMText(text) {
    var that = this
    var tim = app.globalData.TIM_instance
    var staffList = that.data.staffList || []
    // TIM 未就绪或客服名单未加载：每秒重试（最多 5 次），避免刚进页面时实时失效
    if (!tim || !app.globalData.TIM_ready || staffList.length === 0) {
      console.log('TIM: 未就绪，1 秒后重试 nudge')
      that._timRetryCount = (that._timRetryCount || 0) + 1
      if (that._timRetryCount <= 5) {
        setTimeout(function () {
          that._sendTIMText(text)
        }, 1000)
      }
      return
    }
    that._timRetryCount = 0
    for (var i = 0; i < staffList.length; i++) {
      var staff = staffList[i]
      var receiverUserID = 'staff_' + staff.id
      if (!/^[a-zA-Z0-9_.-]{1,32}$/.test(receiverUserID)) continue
      var message = tim.createTextMessage({
        to: receiverUserID,
        conversationType: 'C2C',
        payload: { text: text },
      })
      tim.sendMessage(message)
        .then(function () {
          console.log('TIM: 发送成功 →', receiverUserID)
        })
        .catch(function (err) {
          // 20003 常见于对方未注册 TIM（未登录过小程序），消息已落库，不影响
          console.warn('TIM: 发送被拒 →', receiverUserID, err.code || err)
        })
    }
  },

  // 注册 TIM 新消息监听：客服回复时实时刷新
  // 不依赖 TIM 实例是否已存在：先注册回调，TIM 就绪后收到消息即可触发
  _setupTIMReceive() {
    var that = this
    app.globalData.TIM_onMessageReceived = function (newMessages) {
      console.log('customerService: TIM 收到 ' + newMessages.length + ' 条新消息')
      that.getNewData()
    }
  },

  // ============================================================
  // 消息交互
  // ============================================================
  showBigPhoto: function (e) {
    var arry = []
    var img = e.currentTarget.dataset.bigimage
    img = img.replace('\r\n', '').trim()
    arry.push(img)
    wx.previewImage({
      urls: arry,
      success: function (res) {},
    })
  },

  // 格式化秒数为 mm:ss
  formatAudioTime: function (seconds) {
    if (!seconds || isNaN(seconds)) return '00:00'
    var m = Math.floor(seconds / 60)
    var s = Math.floor(seconds % 60)
    return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s)
  },

  // 滑块拖动结束，跳转到指定位置
  onSliderChange: function (e) {
    var newTime = e.detail.value
    innerAudioContext.seek(newTime)
    if (this.data.isAudioPlaying) {
      var that = this
      setTimeout(function () { innerAudioContext.play() }, 100)
    }
    this.setData({
      audioCurrentTime: newTime,
      audioCurrentTimeText: this.formatAudioTime(newTime),
    })
  },

  // 滑块拖动中，实时更新显示，并记录待定 seek 位置
  onSliderChanging: function (e) {
    var newTime = e.detail.value
    this.setData({
      audioCurrentTime: newTime,
      audioCurrentTimeText: this.formatAudioTime(newTime),
      _pendingSeek: newTime,
    })
  },

  playAudio: function (e) {
    var that = this
    var item = e.currentTarget.dataset.item
    if (!item || !item.msg) return

    // 如果点击的是正在播放的音频 → 暂停/恢复
    if (this.data.playingAudioId === item.id) {
      if (innerAudioContext.paused) {
        innerAudioContext.play()
      } else {
        innerAudioContext.pause()
      }
      return
    }

    innerAudioContext.offTimeUpdate()
    innerAudioContext.offEnded()
    innerAudioContext.offStop()
    innerAudioContext.offPlay()
    innerAudioContext.offPause()
    innerAudioContext.offError()

    var duration = item.duration || 0
    var pendingSeek = this.data._pendingSeek || 0
    this.setData({
      playingAudioId: item.id,
      isAudioPlaying: true,
      audioCurrentTime: pendingSeek,
      audioPlayDuration: duration,
      audioCurrentTimeText: this.formatAudioTime(pendingSeek),
      audioDurationText: this.formatAudioTime(duration),
      _pendingSeek: 0,
    })

    innerAudioContext.onTimeUpdate(function () {
      if (that.data.playingAudioId !== item.id) return
      var currentTime = innerAudioContext.currentTime || 0
      var dur = innerAudioContext.duration || duration
      that.setData({
        audioCurrentTime: currentTime,
        audioPlayDuration: dur,
        audioCurrentTimeText: that.formatAudioTime(currentTime),
        audioDurationText: that.formatAudioTime(dur),
      })
    })

    innerAudioContext.onEnded(function () {
      if (that.data.playingAudioId !== item.id) return
      that.setData({
        isAudioPlaying: false,
        audioCurrentTime: 0,
        audioCurrentTimeText: '00:00',
      })
    })

    innerAudioContext.onStop(function () {
      if (that.data.playingAudioId !== item.id) return
      that.setData({
        isAudioPlaying: false,
        audioCurrentTime: 0,
        audioCurrentTimeText: '00:00',
      })
    })

    innerAudioContext.onPlay(function () {
      that.setData({ isAudioPlaying: true })
      if (pendingSeek > 0) {
        innerAudioContext.seek(pendingSeek)
      }
    })

    innerAudioContext.onPause(function () {
      that.setData({ isAudioPlaying: false })
    })

    innerAudioContext.onError(function (res) {
      console.log(res.errMsg)
      console.log(res.errCode)
    })

    innerAudioContext.src = item.msg
    innerAudioContext.autoplay = true
  },

  changeKeyboardType() {
    this.setData({
      keyboardType: !this.data.keyboardType,
      utilUp: false,
    })
  },

  recordStart(e) {
    this.data.startTimestamp = Date.now()
    const options = {
      duration: 600000,
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 96000,
      format: 'mp3',
      frameSize: 50,
    }
    recorder.start(options)
  },

  recordEnd(e) {
    recorder.stop()
  },

  getKeyboardHeight(e) {
    if (this.data.keyboardUp || e.detail.height == 0) return
    this.setData({
      keyboardHeight: e.detail.height,
    }, () => {
      this.setData({
        keyboardUp: true,
        utilUp: false,
        keyboardDownClass: 'keyboardDown',
      })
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
    this.setData({
      keyboardUp: false,
      keyboardHeight: this.data.utilUp ? '200' : this.data.keyboardHeight,
      utilUp: this.data.utilUp ? true : false,
      utilDownClass: 'utilDown',
      keyboardDownClass: 'keyboardDown',
    })
  },

  utilChange(e) {
    var turningOn = !this.data.utilUp
    this.setData({
      utilUp: turningOn,
      keyboardHeight: this.data.utilUp ? '200' : '',
      utilDownClass: 'utilDown',
      keyboardDownClass: 'keyboardDown',
    })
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

  chooseMedia(e) {
    let that = this
    let image = e.currentTarget.dataset.id == 0
    wx.chooseMedia({
      count: image ? 9 : 1,
      mediaType: image ? ['image'] : ['video'],
      sourceType: ['album', 'camera'],
      maxDuration: 30,
      camera: 'back',
      success: res => {
        if (res.tempFiles) {
          if (res.tempFiles.length == 0) {
            console.log('选择了0个文件')
          } else {
            for (var i = 0; i < res.tempFiles.length; i++) {
              var filePath = res.tempFiles[i].tempFilePath
              if (image) {
                that.uploadImage(filePath)
              } else {
                that.uploadVideo(filePath)
              }
            }
          }
        }
      },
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
        let a = JSON.parse(res.data)
        if (a.object) {
          if (a.object.length > 10) {
            that.sendMsgExec(2, a.object, 0)
          }
        }
      },
    })
  },

  uploadVideo(filePath) {
    let that = this
    wx.uploadFile({
      filePath: filePath,
      name: 'file',
      url: app.globalData.UploadFile,
      formData: {
        oldUrl: '',
      },
      success: res => {
        let a = JSON.parse(res.data)
        if (a.object) {
          if (a.object.length > 10) {
            that.sendMsgExec(4, a.object, 0)
          }
        }
      },
    })
  },

  uploadAudio(filePath, duration) {
    let that = this
    wx.uploadFile({
      filePath: filePath,
      name: 'file',
      url: app.globalData.UploadFile,
      formData: {
        oldUrl: '',
      },
      success: res => {
        let a = JSON.parse(res.data)
        if (a.object) {
          if (a.object.length > 10) {
            that.sendMsgExec(3, a.object, duration)
          }
        }
      },
    })
  },

  returnBack() {
    wx.navigateBack({ delta: 0 })
  },

  onShow() {
    // 每次显示时增量刷新；列表为空（首次加载未完成/失败）时由 getOldData 兜底拉最新
    if (!this.data.recordList || this.data.recordList.length === 0) {
      this.getOldData()
    } else {
      this.getNewData()
    }
  },

  onUnload() {
    innerAudioContext.stop()
    innerAudioContext.offTimeUpdate()
    innerAudioContext.offEnded()
    innerAudioContext.offStop()
    innerAudioContext.offPlay()
    innerAudioContext.offPause()
    innerAudioContext.offError()
    if (app.globalData.TIM_onMessageReceived) {
      app.globalData.TIM_onMessageReceived = null
    }
  },
})
