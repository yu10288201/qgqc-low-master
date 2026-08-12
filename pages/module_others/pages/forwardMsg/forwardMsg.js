// pages/module_others/pages/forwardMsg/forwardMsg.js
// 转发"选择一个聊天"（仿微信）：两种模式
//   1. 分享给好友（默认）：勾选多个好友 → 发送，同时转发给多个好友
//   2. 群发组：选择已设置的群发组 → 转发给组内全部成员
// 待转发内容由 globalData.forwardMsg 传入（单条消息）
const app = getApp()
const TIM = require('tim-wx-sdk');

const defaultAvatarUrl = 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0'

Page({
  data: {
    return_out_top: 0,
    return_out_height: 44,
    contentTop: 100,
    defaultAvatar: defaultAvatarUrl,
    mode: 'friend',      // friend = 分享给好友 / group = 群发组
    list: [],            // 全部好友（selectFriendList 返回）
    filteredList: [],    // 按搜索词过滤后的好友列表
    keyword: '',
    selectedMap: {},     // 已勾选好友：{ customer_id: true }
    selectedCount: 0,
    groupList: [],       // 群发组列表
    loading: false,
    groupsLoading: false,
    sending: false,      // 防止重复点击发送
  },

  onLoad(options) {
    let sis = wx.getSystemInfoSync()
    let mbbc = wx.getMenuButtonBoundingClientRect()
    let navH = (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)
    this.setData({
      return_out_top: sis.statusBarHeight,
      return_out_height: navH,
      contentTop: sis.statusBarHeight + navH + 10,
    })
    this.loadFriendList();
    console.log('[转发] onLoad 待转发内容:', JSON.stringify(app.globalData.forwardMsg));
    // 无待转发内容时提示并返回
    if (!app.globalData.forwardMsg || !app.globalData.forwardMsg.msg) {
      app.globalData.forwardMsg = null;
      wx.showToast({ title: '转发内容为空', icon: 'none' });
      setTimeout(function () {
        wx.navigateBack({ delta: 1 });
      }, 800);
      return;
    }
  },

  onShow() {
    // 从"创建群组"页返回时刷新群发组列表
    if (this.data.mode == 'group') {
      this.loadGroupList();
    }
  },

  returnBack() {
    wx.navigateBack({ delta: 1 })
  },

  // ================= 模式切换 =================
  switchMode(e) {
    var mode = e.currentTarget.dataset.mode;
    if (!mode || mode == this.data.mode) return;
    this.setData({ mode: mode });
    console.log('[转发] 切换到模式:', mode);
    if (mode == 'group') {
      this.loadGroupList();
    }
  },

  gotoCreateGroup() {
    wx.navigateTo({ url: '/pages/module_others/pages/createGroup/createGroup' });
  },

  // ================= 好友模式 =================
  // 加载好友列表
  loadFriendList() {
    var that = this;
    if (this.data.loading) return;
    this.setData({ loading: true });
    wx.request({
      url: app.globalData.selectFriendList,
      data: { customer_id: app.globalData.customerInf.id },
      method: 'POST',
      dataType: 'json',
      header: { 'content-type': 'application/json' },
      success: function (res) {
        that.setData({ loading: false });
        if (res.data.code == 1000) {
          var list = Array.isArray(res.data.data) ? res.data.data : [];
          that.setData({ list: list });
          that.applyFilter(that.data.keyword);
        } else {
          wx.showModal({ title: '提示', content: res.data.result || '加载好友失败', showCancel: false });
        }
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '网络异常', icon: 'none' });
      }
    });
  },

  onSearchInput(e) {
    var keyword = e.detail.value || '';
    this.setData({ keyword: keyword });
    this.applyFilter(keyword);
  },

  // 本地过滤好友（姓名/备注/ID）
  applyFilter(keyword) {
    var list = this.data.list;
    var kw = (keyword || '').trim().toLowerCase();
    var filtered = list;
    if (kw) {
      filtered = list.filter(function (it) {
        return (it.customer_name || '').toLowerCase().indexOf(kw) >= 0
          || (it.remark || '').toLowerCase().indexOf(kw) >= 0
          || (it.user_code || '').toLowerCase().indexOf(kw) >= 0;
      });
    }
    this.setData({ filteredList: filtered });
  },

  // 勾选/取消勾选好友
  toggleSelect(e) {
    var id = e.currentTarget.dataset.customer_id;
    if (!id) return;
    var map = Object.assign({}, this.data.selectedMap || {});
    if (map[id]) {
      delete map[id];
    } else {
      map[id] = true;
    }
    this.setData({ selectedMap: map, selectedCount: Object.keys(map).length });
  },

  // 发送给已选好友
  sendToSelected() {
    var that = this;
    if (this.data.selectedCount <= 0) {
      wx.showToast({ title: '请选择好友', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '转发',
      content: '将转发给 ' + this.data.selectedCount + ' 位好友？',
      success: function (res) {
        if (!res.confirm) return;
        var ids = Object.keys(that.data.selectedMap).map(Number);
        that.sendToAll(ids);
      }
    });
  },

  // ================= 群发组模式 =================
  // 加载群发组列表
  loadGroupList() {
    var that = this;
    if (this.data.groupsLoading) return;
    this.setData({ groupsLoading: true });
    var reqUrl = app.globalData.selectBroadcastGroupList;
    var reqData = { customer_id: app.globalData.customerInf.id };
    console.log('[转发] loadGroupList 请求URL:', reqUrl);
    console.log('[转发] loadGroupList 参数:', JSON.stringify(reqData));
    wx.request({
      url: reqUrl,
      data: reqData,
      method: 'POST',
      dataType: 'json',
      header: { 'content-type': 'application/json' },
      success: function (res) {
        that.setData({ groupsLoading: false });
        console.log('[转发] loadGroupList 完整响应:', JSON.stringify(res.data));
        if (res.data.code == 1000) {
          var list = (res.data.data && res.data.data.list) || [];
          console.log('[转发] loadGroupList 群组数量:', list.length);
          if (list.length > 0) {
            console.log('[转发] loadGroupList 第一个群组:', JSON.stringify(list[0]));
          }
          that.setData({ groupList: list });
        } else {
          console.log('[转发] loadGroupList 接口失败 code=' + res.data.code + ' result=', res.data.result);
          wx.showModal({ title: '提示', content: res.data.result || '加载群组失败', showCancel: false });
        }
      },
      fail: function (err) {
        that.setData({ groupsLoading: false });
        console.error('[转发] loadGroupList 网络异常:', err);
        wx.showToast({ title: '网络异常', icon: 'none' });
      }
    });
  },

  // 点击群组 → 转发给全部成员
  forwardToGroup(e) {
    var that = this;
    // 长按后松开可能误触发 tap，500ms 内忽略
    if (this._groupLongPressAt && Date.now() - this._groupLongPressAt < 500) return;
    var group = e.currentTarget.dataset.group;
    if (!group) return;
    var members = group.members || [];
    if (members.length == 0) {
      wx.showToast({ title: '该组暂无成员', icon: 'none' });
      return;
    }
    console.log('[转发] forwardToGroup 选择群组:', JSON.stringify({ group_id: group.group_id, group_name: group.group_name, member_count: members.length }));
    wx.showModal({
      title: '群发转发',
      content: '将转发给「' + group.group_name + '」的 ' + members.length + ' 位成员？',
      success: function (res) {
        if (!res.confirm) return;
        var ids = members.map(function (m) { return m.customer_id; });
        console.log('[转发] forwardToGroup 目标成员IDs:', JSON.stringify(ids));
        that.sendToAll(ids);
      }
    });
  },

  // 长按群组 → 删除
  deleteGroup(e) {
    var that = this;
    var group = e.currentTarget.dataset.group;
    if (!group || !group.group_id) return;
    this._groupLongPressAt = Date.now();
    console.log('[转发] deleteGroup 请求:', JSON.stringify({ group_id: group.group_id, customer_id: app.globalData.customerInf.id }));
    wx.showModal({
      title: '删除群组',
      content: '确定删除「' + group.group_name + '」吗？',
      confirmColor: '#e64340',
      success: function (res) {
        if (!res.confirm) return;
        wx.request({
          url: app.globalData.deleteBroadcastGroup,
          method: 'POST',
          dataType: 'json',
          header: { 'content-type': 'application/json' },
          data: { group_id: group.group_id, customer_id: app.globalData.customerInf.id },
          success: function (r) {
            console.log('[转发] deleteGroup 完整响应:', JSON.stringify(r.data));
            if (r.data && r.data.code == 1000) {
              wx.showToast({ title: '已删除', icon: 'success' });
              that.loadGroupList();
            } else {
              wx.showModal({ title: '提示', content: (r.data && r.data.result) || '删除失败', showCancel: false });
            }
          },
          fail: function (err) {
            console.error('[转发] deleteGroup 网络异常:', err);
            wx.showModal({ title: '提示', content: '网络异常', showCancel: false });
          }
        });
      }
    });
  },

  // ================= 发送逻辑 =================
  // 转发给单个接收方（插入消息记录 + RabbitMQ 推送 + TIM 文字实时送达）
  forwardToOne(receiver_id, callback) {
    var that = this;
    var fwd = app.globalData.forwardMsg;
    if (!fwd || !fwd.msg) {
      callback(false);
      return;
    }
    var sender_id = app.globalData.customerInf.id;
    if (!sender_id || !receiver_id) {
      callback(false);
      return;
    }
    // shop_id 与发送消息保持一致（当前用户所在店铺）
    var shop_id = app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id : 0;
    var msg_type = fwd.msg_type || 1;
    var data = {
      shop_id: shop_id,
      msg_type: msg_type,
      duration: fwd.duration || 0,
      msg: fwd.msg,
      wechat_type: 3,
      sender_id: sender_id,
      receiver_id: receiver_id,
    };
    console.log('[转发] forwardToOne 发送 receiver_id=' + receiver_id + ' 请求:', JSON.stringify(data));
    wx.request({
      url: app.globalData.insertWechatMsgRecord,
      method: 'POST',
      data: data,
      success: function (res) {
        console.log('[转发] forwardToOne receiver_id=' + receiver_id + ' 响应:', JSON.stringify(res.data));
        if (res.data && res.data.code == 1000) {
          // 推送给接收方（与发送消息一致）
          that.sendRabbitMqMsg(3, shop_id, sender_id, receiver_id);
          // 文字消息同步 TIM 实时送达
          if (msg_type == 1) {
            that._sendTIMText(fwd.msg, receiver_id);
          }
          callback(true);
        } else {
          callback(false);
        }
      },
      fail: function (err) {
        console.error('[转发] forwardToOne receiver_id=' + receiver_id + ' 网络异常:', err);
        callback(false);
      }
    });
  },

  // 顺序转发给多个接收方（成功的不重试，避免重复落库）
  sendToAll(ids) {
    var that = this;
    if (this.data.sending) return;
    if (!ids || ids.length == 0) return;

    // 去重 + 剔除自己
    var me = app.globalData.customerInf ? app.globalData.customerInf.id : 0;
    var seen = {};
    var targetIds = [];
    ids.forEach(function (id) {
      id = Number(id);
      if (!id || id <= 0) return;
      if (id == me) return;
      if (seen[id]) return;
      seen[id] = true;
      targetIds.push(id);
    });
    if (targetIds.length == 0) {
      wx.showToast({ title: '没有可转发的对象', icon: 'none' });
      return;
    }
    console.log('[转发] sendToAll 目标(去重后)数量:', targetIds.length, JSON.stringify(targetIds));

    this.setData({ sending: true });
    var total = targetIds.length;
    var successCount = 0;
    var failCount = 0;
    var index = 0;

    function next() {
      if (index >= total) {
        // 全部完成
        that.setData({ sending: false });
        app.globalData.forwardMsg = null;
        wx.hideLoading();
        console.log('[转发] sendToAll 完成 成功=' + successCount + ' 失败=' + failCount);
        if (failCount > 0) {
          wx.showModal({
            title: '提示',
            content: '已转发 ' + successCount + ' 条，失败 ' + failCount + ' 条',
            showCancel: false,
            success: function () {
              that.backAfterForward();
            }
          });
        } else {
          // 提示停留久一点再返回（toast 时长与返回延迟保持一致）
          wx.showToast({ title: '已转发', icon: 'success', duration: 2000 });
          setTimeout(function () {
            that.backAfterForward();
          }, 2000);
        }
        return;
      }
      wx.showLoading({ title: '转发中 (' + (index + 1) + '/' + total + ')', mask: true });
      that.forwardToOne(targetIds[index], function (ok) {
        index++;
        if (ok) {
          successCount++;
        } else {
          failCount++;
        }
        next();
      });
    }
    next();
  },

  // 转发完成后刷新上一页（聊天详情）并返回
  backAfterForward() {
    var pages = getCurrentPages();
    var prePage = pages.length >= 2 ? pages[pages.length - 2] : null;
    if (prePage && prePage.route && prePage.route.indexOf('chatWithCustDetail') >= 0) {
      prePage.getNewData();
    }
    wx.navigateBack({ delta: 1 });
  },

  // RabbitMQ 推送（复用聊天详情页的推送方式）
  sendRabbitMqMsg(wechat_type, shop_id, sender_id, receiver_id) {
    var msgObj = {
      data: {
        msg: {
          type: "wechat",
          tg: "wechat",
          shop_id: shop_id,
          wechat_type: wechat_type,
          sender_id: sender_id,
          receiver_id: receiver_id,
        }
      }
    };
    var msgJson = JSON.stringify(msgObj);
    wx.request({
      url: app.globalData.SendRabbitMqMsg,
      method: 'POST',
      data: {
        task_queue_names: app.globalData.hj + "_qgqc_" + receiver_id,
        msg: msgJson,
      },
      success: function () {},
      fail: function () {}
    });
  },

  // TIM 发送文本（仅文字消息，对方在线时秒收；离线由后端接口落库兜底）
  _sendTIMText(text, receiverID) {
    var tim = app.globalData.TIM_instance;
    if (!tim || !app.globalData.TIM_ready) return;
    var senderID = app.globalData.TIM_userID;
    if (!receiverID || !/^[a-zA-Z0-9_.-]{1,32}$/.test(String(receiverID))) return;
    if (!senderID || !/^[a-zA-Z0-9_.-]{1,32}$/.test(String(senderID))) return;
    var message = tim.createTextMessage({
      to: String(receiverID),
      conversationType: TIM.TYPES.CONV_C2C,
      payload: { text: text }
    });
    tim.sendMessage(message)
      .then(function () {})
      .catch(function (err) {
        console.warn('TIM 转发发送失败', err);
      });
  },
})
