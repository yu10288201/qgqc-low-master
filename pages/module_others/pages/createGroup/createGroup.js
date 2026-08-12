// pages/module_others/pages/createGroup/createGroup.js
// 创建群发组：组名称 + 按名称搜索好友 + 勾选成员 → 保存到后端
const app = getApp()

const defaultAvatarUrl = 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0'

Page({
  data: {
    return_out_top: 0,
    return_out_height: 44,
    contentTop: 100,
    defaultAvatar: defaultAvatarUrl,
    list: [],          // 全部好友（selectFriendList 返回）
    filteredList: [],  // 按搜索词过滤后的列表
    keyword: '',
    groupName: '',
    selectedMap: {},   // 已勾选的好友：{ customer_id: true }
    selectedCount: 0,
    loading: false,
    saving: false,     // 防止重复提交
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
  },

  returnBack() {
    wx.navigateBack({ delta: 1 })
  },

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
        console.log('[建组] loadFriendList 响应:', JSON.stringify(res.data));
        if (res.data.code == 1000) {
          var list = Array.isArray(res.data.data) ? res.data.data : [];
          that.setData({ list: list });
          that.applyFilter(that.data.keyword);
        } else {
          wx.showModal({ title: '提示', content: res.data.result || '加载好友失败', showCancel: false });
        }
      },
      fail: function (err) {
        that.setData({ loading: false });
        console.error('[建组] loadFriendList 网络异常:', err);
        wx.showToast({ title: '网络异常', icon: 'none' });
      }
    });
  },

  onGroupNameInput(e) {
    this.setData({ groupName: e.detail.value || '' });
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

  // 保存群组
  saveGroup() {
    var that = this;
    var groupName = (this.data.groupName || '').trim();
    if (!groupName) {
      wx.showToast({ title: '请输入组名称', icon: 'none' });
      return;
    }
    if (this.data.selectedCount <= 0) {
      wx.showToast({ title: '请选择成员', icon: 'none' });
      return;
    }
    if (this.data.saving) return;
    this.setData({ saving: true });
    var memberIds = Object.keys(this.data.selectedMap).map(Number);
    var reqData = {
      customer_id: app.globalData.customerInf.id,
      group_name: groupName,
      member_ids: memberIds,
    };
    console.log('[建组] saveGroup 请求:', JSON.stringify(reqData));
    wx.request({
      url: app.globalData.insertBroadcastGroup,
      method: 'POST',
      dataType: 'json',
      header: { 'content-type': 'application/json' },
      data: reqData,
      success: function (res) {
        that.setData({ saving: false });
        console.log('[建组] saveGroup 响应:', JSON.stringify(res.data));
        if (res.data.code == 1000) {
          wx.showToast({ title: '保存成功', icon: 'success', duration: 1500 });
          setTimeout(function () {
            wx.navigateBack({ delta: 1 });
          }, 1500);
        } else {
          wx.showModal({ title: '提示', content: res.data.result || '保存失败', showCancel: false });
        }
      },
      fail: function (err) {
        that.setData({ saving: false });
        console.error('[建组] saveGroup 网络异常:', err);
        wx.showModal({ title: '提示', content: '网络异常', showCancel: false });
      }
    });
  },
})
