const themeApi = require('../themeApi')

Page({
  data: {
    activityNo: '',
    titleKeyword: '',
    dateStart: '',
    dateEnd: '',
    hasFilter: false,
    activityList: [],
    page: 1,
    total: 0,
    loading: false,
    headerHeight: 0,
    // 名单弹窗
    rosterModal: false,
    rosterList: [],
    rosterActivityId: '',
    rosterActivityTitle: '',
    rosterActivityDate: '',
    rosterLoading: false,
    rosterPage: 1,
    rosterTotal: 0,
  },

  onLoad() {
    themeApi.login().catch(() => {})
    this.loadActivities(true)
  },

  onReady() {
    const query = wx.createSelectorQuery()
    query.select('#search-header').boundingClientRect(rect => {
      if (rect) this.setData({ headerHeight: rect.height })
    }).exec()
  },

  onPullDownRefresh() { this.loadActivities(true) },
  onReachBottom() {
    const { activityList, total } = this.data
    if (activityList.length < total) this.loadActivities(false)
  },

  onSearchInput(e) {
    const val = e.detail.value
    const field = e.currentTarget.dataset.field
    this.setData({
      [field]: val,
      hasFilter: !!(val || this.data.dateStart || this.data.dateEnd || this.data.activityNo)
    })
  },

  onDateStartChange(e) {
    const val = e.detail.value
    if (this.data.dateEnd && val > this.data.dateEnd) {
      wx.showToast({ title: '开始日期不能晚于结束日期', icon: 'none', duration: 3000 })
      return
    }
    this.setData({ dateStart: val, hasFilter: !!(val || this.data.titleKeyword || this.data.dateEnd) })
  },

  onDateEndChange(e) {
    const val = e.detail.value
    if (this.data.dateStart && val < this.data.dateStart) {
      wx.showToast({ title: '结束日期不能早于开始日期', icon: 'none', duration: 3000 })
      return
    }
    this.setData({ dateEnd: val, hasFilter: !!(val || this.data.titleKeyword || this.data.dateStart) })
  },

  onClear() {
    if (!this.data.hasFilter) return
    this.setData({ activityNo: '', titleKeyword: '', dateStart: '', dateEnd: '', hasFilter: false })
    this.loadActivities(true)
  },

  onSearch() {
    if (this.data.loading) return
    this.loadActivities(true)
  },

  loadActivities(reset) {
    if (this.data.loading) return
    const page = reset ? 1 : this.data.page
    this.setData({ loading: true, page: page })
    const { activityNo, titleKeyword, dateStart, dateEnd } = this.data
    const params = { pageNum: page, pageSize: 10 }
    if (activityNo) params.activityNo = activityNo
    if (titleKeyword) params.titleKeyword = titleKeyword
    if (dateStart) params.dateStart = dateStart
    if (dateEnd) params.dateEnd = dateEnd
    themeApi.request({
      url: '/activity/history',
      data: params
    }).then(res => {
      wx.stopPullDownRefresh()
      if (!res || res.code !== 200 || !res.data) {
        this.setData({ loading: false })
        if (reset) {
          wx.showToast({ title: res && res.msg ? res.msg : '暂无历史活动数据', icon: 'none', duration: 3000 })
        }
        return
      }
      const records = (res.data.records || []).map(item => {
        const s = item.activityDateStart ? item.activityDateStart.slice(0, 10) : ''
        return Object.assign({}, item, {
          activityTimeStr: s || '—'
        })
      })
      this.setData({
        activityList: reset ? records : this.data.activityList.concat(records),
        page: page + 1,
        total: res.data.total || 0,
        loading: false
      })
    }).catch(() => {
      wx.stopPullDownRefresh()
      this.setData({ loading: false })
      wx.showToast({ title: '网络异常，请重试', icon: 'none', duration: 3000 })
    })
  },

  // 名单弹窗
  onRoster(e) {
    const item = e.currentTarget.dataset.item
    const dateStr = item.activityDateStart ? item.activityDateStart.slice(0, 10) : ''
    this.setData({
      rosterModal: true,
      rosterActivityId: item.activityNo,
      rosterActivityTitle: item.title || '',
      rosterActivityDate: dateStr,
      rosterList: []
    })
    this.loadRosterList(true)
  },

  onCloseRoster() { this.setData({ rosterModal: false }) },
  stopPropagation() {},

  loadRosterList(reset) {
    if (this.data.rosterLoading) return
    const page = reset ? 1 : this.data.rosterPage
    this.setData({ rosterLoading: true })
    themeApi.request({
      url: '/signup/roster',
      data: { activityNo: this.data.rosterActivityId, pageNum: page, pageSize: 20 }
    }).then(res => {
      if (!res || res.code !== 200 || !res.data) {
        this.setData({ rosterLoading: false })
        return
      }
      const list = (res.data.records || []).map(r => ({
        ...r,
        // 好友状态字段由后端返回，与通讯录保持一致：
        // isFriend: 1=已是好友, 0=不是
        // sentPendingRequestId: >0 表示已发送待处理的好友申请
        // lastRequestStatus: -1=无记录, 0=待处理, 1=已同意, 2=已拒绝
        isFriend: r.isFriend || 0,
        sentPendingRequestId: r.sentPendingRequestId || 0,
        lastRequestStatus: r.lastRequestStatus != null ? r.lastRequestStatus : -1,
        _addStatus: 'idle' // idle | loading | done (仅用于当前操作后的本地状态)
      }))
      this.setData({
        rosterList: reset ? list : this.data.rosterList.concat(list),
        rosterPage: page + 1,
        rosterTotal: res.data.total || 0,
        rosterLoading: false
      })
    }).catch(() => {
      this.setData({ rosterLoading: false })
    })
  },

  onRosterReachBottom() {
    if (this.data.rosterList.length < this.data.rosterTotal) {
      this.loadRosterList(false)
    }
  },

  // 添加好友——交互逻辑与通讯录一致
  onAddFriend(e) {
    const item = e.currentTarget.dataset.item
    const idx = this.data.rosterList.findIndex(r => r.customerId === item.customerId)
    if (idx < 0) return
    const rosterList = this.data.rosterList
    rosterList[idx]._addStatus = 'loading'
    this.setData({ rosterList })
    const app = getApp()
    const that = this
    wx.request({
      url: app.globalData.sendFriendRequest,
      data: {
        sender_id: app.globalData.customerInf.id,
        receiver_id: item.customerId
      },
      method: 'POST',
      dataType: 'json',
      header: { 'content-type': 'application/json' },
      success: res => {
        if (res.data.code == 1000) {
          const requestId = res.data.data ? res.data.data.id : 0
          rosterList[idx]._addStatus = 'idle'
          // 更新好友状态字段，与通讯录保持一致
          rosterList[idx].sentPendingRequestId = requestId || 1
          rosterList[idx].lastRequestStatus = 0
          wx.showToast({ title: '已发送好友申请', icon: 'success', duration: 5000 })
        } else {
          rosterList[idx]._addStatus = 'idle'
          wx.showToast({ title: res.data.result || '发送失败', icon: 'none', duration: 5000 })
        }
        that.setData({ rosterList })
      },
      fail: () => {
        rosterList[idx]._addStatus = 'idle'
        that.setData({ rosterList })
      }
    })
  }
})
