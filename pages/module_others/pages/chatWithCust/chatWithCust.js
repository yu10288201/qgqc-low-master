// pages/shop_manage/pages/chatWithCust/chatWithCust.js
const app = getApp()
const at = require('../utils/wechat.format.atim.js')
const TIM = require('tim-wx-sdk');

const defaultAvatarUrl = 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0'


Page({

    /**
     * 页面的初始数据
     */
    data: {
        pageIndex: 0,
        phone:'',
        nickname:'',
        tmp_nick_name:'',
        avatarUrl: defaultAvatarUrl,
        msgList: [],
        total_is_not_read_count:0,
        msgPageIndex: 0,
        hasNextMsgPage: true,
        isLoadingMsgPage: false,
        // 实时推送已切换为 TIM SDK，不再使用轮询和 WebSocket
        // 通讯录相关
        contactList: [],
        contactPageIndex: 1,
        hasNextContactPage: true,
        isLoadingContact: false,
        pendingRequestCount: 0,
        pendingFriendRequests: [],
        searchKeyword: '',
        searchTimer: null,
        headerTitle: '乔信',
    },

    /**
     * 生命周期函数--监听页面加载
     */
    onLoad(options) {
        // console.log(app.globalData.shopid)
        //返回块Top
        // console.log(sis.statusBarHeight)
        //返回块高度
        // console.log(mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)
        //底部栏高度
        // console.log(sis.screenHeight - sis.safeArea.bottom)
        let sis = wx.getSystemInfoSync()
        let mbbc = wx.getMenuButtonBoundingClientRect()
        this.setData({
            return_out_top: sis.statusBarHeight,
            return_out_height: (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2),
            tabBarHeight: sis.screenHeight - sis.safeArea.bottom,
            swiperHeight: sis.safeArea.bottom - (sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)) - 50,
            swiperTop: sis.statusBarHeight + (mbbc.height + (mbbc.top - sis.statusBarHeight) * 2)
        })

        this.initMsg();
        this.selectCustomerInfByOpenIdNew();
        // 实时推送已切换为 TIM SDK，启动 TIM 消息监听
        this._setupTIMListener();
    },

    sortMsgListByLastTime(msgList) {
      return msgList.sort((a, b) => {
          const timeA = a.lstWechatMsgRecord && a.lstWechatMsgRecord.length > 0
              ? new Date(a.lstWechatMsgRecord[0].create_time.replace(' ', 'T')).getTime()
              : 0;
          const timeB = b.lstWechatMsgRecord && b.lstWechatMsgRecord.length > 0
              ? new Date(b.lstWechatMsgRecord[0].create_time.replace(' ', 'T')).getTime()
              : 0;
          return timeB - timeA;
      });
  },
    getTotalUnreadCount(msgList) {
        return msgList.reduce((total, msg) => {
            const records = msg.lstWechatMsgRecord || [];
            return total + (records.length > 0 ? (records[0].is_not_read_count || 0) : 0);
        }, 0);
    },
    formatMsgList(msgList) {
        msgList.forEach(msg => {
            const records = msg.lstWechatMsgRecord || [];
            if (records.length > 0) {
                msg.time = at.weChatTimeFormat(records[0].create_time);
            }
        });
        return msgList;
    },
    initMsg(silent) {
        this.loadMsgPage(1, true, silent);
    },
    loadNextMsgPage() {
        if (this.data.isLoadingMsgPage || !this.data.hasNextMsgPage) {
            return;
        }
        this.loadMsgPage(this.data.msgPageIndex + 1, false, true);
    },
    loadMsgPage(pageIndex, replace, silent) {
        if (this.data.isLoadingMsgPage || (!replace && !this.data.hasNextMsgPage)) {
            return;
        }
        const that = this;
        this.setData({ isLoadingMsgPage: true });
        if (replace && !silent) {
            wx.showLoading({ title: '请稍后' });
        }
        const shop_id = app.globalData.shopdetail.length > 0 ? app.globalData.shopdetail.shop_id : 0;
        const bind_person_id = app.globalData.customerInf.id;
        wx.request({
            url: app.globalData.selectWeChatMsgRecord_QGQC_Customer_Page,
            data: {
                shop_id,
                bind_person_id,
                page_index: pageIndex,
            },
            success: res => {
                console.log('会话列表分页接口响应:', res.data);
                if (res.data.code == 1000) {
                    const pageData = res.data.data || {};
                    const pageList = that.formatMsgList(Array.isArray(pageData.list) ? pageData.list : []);
                    const msgList = replace ? pageList : that.data.msgList.concat(pageList);
                    that.setData({
                        msgList,
                        total_is_not_read_count: that.getTotalUnreadCount(msgList),
                        msgPageIndex: pageData.page_index || pageIndex,
                        hasNextMsgPage: pageData.has_next === true,
                    });
                    if (!replace) {
                        console.log('会话列表分页结果:', pageData);
                        wx.showToast({ title: '分页加载成功', icon: 'success' });
                    }
                } else if (!silent) {
                    wx.showModal({ title: '提示', content: res.data.result || '分页接口请求失败', showCancel: false });
                }
            },
            fail: err => {
                console.error('会话列表分页接口请求失败:', err);
                if (!silent) {
                    wx.showModal({ title: '提示', content: '分页接口网络请求失败', showCancel: false });
                }
            },
            complete: () => {
                that.setData({ isLoadingMsgPage: false });
                if (replace && !silent) {
                    wx.hideLoading();
                }
            }
        });
    },
    selectWechatMsgRecord_Last(wechat_type,sender_id,receiver_id) {
        //获取最新的消息
        var that = this
        wx.request({
            url: app.globalData.selectWechatMsgRecord_Last,
            // url: 'http://localhost:8080/evaluation/selectWeChatMsgRecord_QGQC_Customer',23112123
            data: {
                wechat_type: wechat_type,
                sender_id: sender_id,
                receiver_id: receiver_id,
                // 传入当前用户，过滤已删除消息（仅自己删除）
                current_user_id: app.globalData.customerInf ? app.globalData.customerInf.id : 0,
            },
            success: res => {
                if (res.data.code == 1000) {
                    if(res.data.data != null && res.data.data.length>0){
                      console.log(res.data.data,'res.data.data')
                        var wechatMsgRecord = res.data.data[0];
                        var msgList = that.data.msgList;
                        var total_is_not_read_count = 0;
                        for(var i = 0;i < msgList.length;i++){
                            var oldItem = msgList[i];
                        
                            if(oldItem.customer_id == wechatMsgRecord.receiver_id || oldItem.customer_id == wechatMsgRecord.sender_id){
                                oldItem.lstWechatMsgRecord = res.data.data;
                                // 同步更新 time 字段，确保排序正确
                                if (res.data.data.length > 0) {
                                    oldItem.time = at.weChatTimeFormat(res.data.data[0].create_time);
                                }
                                console.log("oldItem:",oldItem);
                            }
                            if(oldItem.lstWechatMsgRecord.length!=0){
                                total_is_not_read_count = total_is_not_read_count + oldItem.lstWechatMsgRecord[0].is_not_read_count;
                            }
                        }

                        that.sortMsgListByLastTime(msgList);
                        console.log('123')
                        that.setData({
                            msgList:msgList,
                            total_is_not_read_count:total_is_not_read_count,
                        })
                        
                        
                    }
                }
            },
            fail: res => {
 
            }
        })
    },
    pageChangeEvent(e) {
        console.log(e)
        var current = e.currentTarget.dataset.current ? e.currentTarget.dataset.current : e.detail.current
        var titles = ['乔信', '通讯录', '更多', '我']
        this.setData({
            pageIndex: current,
            headerTitle: titles[current] || '乔信'
        })
        // 切换到通讯录 tab 时加载通讯录数据
        if (current == 1) {
            this.loadPendingRequestCount()
            this.loadContactList(1, true)
        }
    },

    // ============================================================
    // 通讯录相关方法
    // ============================================================

    loadContactList(pageIndex, replace) {
        if (this.data.isLoadingContact || (!replace && !this.data.hasNextContactPage)) {
            return
        }
        var that = this
        var keyword = this.data.searchKeyword || ''
        this.setData({ isLoadingContact: true })
        var url = keyword ? app.globalData.searchCustomer : app.globalData.selectAllCustomer
        var reqData = keyword
            ? { customer_id: app.globalData.customerInf.id, page_index: pageIndex, keyword: keyword }
            : { customer_id: app.globalData.customerInf.id, page_index: pageIndex }
        wx.request({
            url: url,
            data: reqData,
            method: 'POST',
            dataType: 'json',
            header: {
                'content-type': 'application/json'
            },
            success: res => {
                if (res.data.code == 1000) {
                    var pageData = res.data.data || {}
                    var list = Array.isArray(pageData.list) ? pageData.list : []
                    var contactList = replace ? list : that.data.contactList.concat(list)
                    // 同时加载好友申请并合并到列表顶部
                    that.loadPendingRequestsAndMerge(contactList, replace, pageData, pageIndex)
                } else {
                    wx.showModal({
                        title: '提示',
                        content: res.data.result || '加载通讯录失败',
                        showCancel: false
                    })
                    that.setData({ isLoadingContact: false })
                }
            },
            fail: err => {
                console.error('加载通讯录失败:', err)
                that.setData({ isLoadingContact: false })
            }
        })
    },

    loadPendingRequestsAndMerge(contactList, replace, pageData, pageIndex) {
        var that = this
        // 只在首页且无搜索关键词时加载好友申请并置顶
        if (!replace || this.data.searchKeyword) {
            // 给所有普通联系人补上 _key
            for (var i = 0; i < contactList.length; i++) {
                contactList[i]._key = 'c_' + contactList[i].customer_id
            }
            this.setData({
                contactList: contactList,
                contactPageIndex: pageData.page_index || pageIndex,
                hasNextContactPage: pageData.has_next === true,
                isLoadingContact: false
            })
            return
        }
        wx.request({
            url: app.globalData.selectFriendRequests,
            data: { receiver_id: app.globalData.customerInf.id },
            method: 'POST',
            dataType: 'json',
            header: { 'content-type': 'application/json' },
            success: res2 => {
                if (res2.data.code == 1000) {
                    var data = res2.data.data || {}
                    var pendingList = data.list || []
                    // 只取待处理(status==0)的申请
                    var pendingOnly = pendingList.filter(function (r) { return r.status === 0 })
                    var pendingCount = pendingOnly.length
                    // 收集 pending 请求中发送者的 ID，从普通列表中过滤掉（避免重复）
                    var pendingSenderIds = {}
                    for (var i = 0; i < pendingOnly.length; i++) {
                        pendingSenderIds[pendingOnly[i].sender_id] = true
                    }
                    var filteredContactList = contactList.filter(function (c) {
                        return !pendingSenderIds[c.customer_id]
                    })
                    // 给普通联系人补上 _key
                    for (var j = 0; j < filteredContactList.length; j++) {
                        filteredContactList[j]._key = 'c_' + filteredContactList[j].customer_id
                    }
                    // 将 pending 请求转换成统一格式，置顶插入
                    var requestItems = []
                    for (var k = 0; k < pendingOnly.length; k++) {
                        var req = pendingOnly[k]
                        requestItems.push({
                            _key: 'r_' + req.id,
                            customer_id: req.sender_id,
                            customer_name: req.sender_name,
                            avatar_url: req.sender_avatar_url,
                            user_code: req.user_code || '',
                            remark: '',
                            is_friend: 0,
                            sent_pending_request_id: 0,
                            received_pending_request_id: 0,
                            last_request_status: -1,
                            _is_request: true,
                            _request_id: req.id,
                        })
                    }
                    // 好友申请置顶 + 普通用户排后面
                    var mergedList = requestItems.concat(filteredContactList)
                    that.setData({
                        pendingRequestCount: pendingCount,
                        contactList: mergedList,
                        contactPageIndex: pageData.page_index || pageIndex,
                        hasNextContactPage: pageData.has_next === true,
                        isLoadingContact: false
                    })
                } else {
                    for (var i = 0; i < contactList.length; i++) {
                        contactList[i]._key = 'c_' + contactList[i].customer_id
                    }
                    that.setData({
                        contactList: contactList,
                        contactPageIndex: pageData.page_index || pageIndex,
                        hasNextContactPage: pageData.has_next === true,
                        isLoadingContact: false
                    })
                }
            },
            fail: err => {
                console.error('加载好友申请失败:', err)
                for (var i = 0; i < contactList.length; i++) {
                    contactList[i]._key = 'c_' + contactList[i].customer_id
                }
                that.setData({
                    contactList: contactList,
                    contactPageIndex: pageData.page_index || pageIndex,
                    hasNextContactPage: pageData.has_next === true,
                    isLoadingContact: false
                })
            }
        })
    },

    loadNextContactPage() {
        if (this.data.isLoadingContact || !this.data.hasNextContactPage) {
            return
        }
        this.loadContactList(this.data.contactPageIndex + 1, false)
    },

    onSearchInput(e) {
        var that = this
        var keyword = e.detail.value || ''
        this.setData({ searchKeyword: keyword })
        // 防抖：300ms 无输入后再搜索
        if (this.data.searchTimer) {
            clearTimeout(this.data.searchTimer)
        }
        this.data.searchTimer = setTimeout(function () {
            that.loadContactList(1, true)
        }, 300)
    },

    addFriend(e) {
        var that = this
        var receiver_id = e.currentTarget.dataset.receiver_id
        wx.request({
            url: app.globalData.sendFriendRequest,
            data: {
                sender_id: app.globalData.customerInf.id,
                receiver_id: receiver_id,
            },
            method: 'POST',
            dataType: 'json',
            header: {
                'content-type': 'application/json'
            },
            success: res => {
                if (res.data.code == 1000) {
                    wx.showToast({ title: '已发送好友申请', icon: 'success' })
                    // 更新该行的按钮状态为"等待验证"
                    var contactList = that.data.contactList
                    var requestId = res.data.data ? res.data.data.id : 0
                    for (var i = 0; i < contactList.length; i++) {
                        if (contactList[i].customer_id == receiver_id) {
                            contactList[i].sent_pending_request_id = requestId || 1
                            contactList[i].last_request_status = 0
                            break
                        }
                    }
                    that.setData({ contactList: contactList })
                } else {
                    wx.showModal({
                        title: '提示',
                        content: res.data.result || '发送失败',
                        showCancel: false
                    })
                }
            },
            fail: err => {
                console.error('发送好友申请失败:', err)
            }
        })
    },

    handleFriendRequest(e) {
        var that = this
        var request_id = e.currentTarget.dataset.request_id
        var status = e.currentTarget.dataset.status  // 1=同意, 2=拒绝

        wx.request({
            url: app.globalData.handleFriendRequest,
            data: {
                request_id: request_id,
                status: status,
            },
            method: 'POST',
            dataType: 'json',
            header: {
                'content-type': 'application/json'
            },
            success: res => {
                if (res.data.code == 1000) {
                    wx.showToast({
                        title: status == 1 ? '已同意' : '已拒绝',
                        icon: 'success'
                    })
                    // 刷新通讯录数据
                    that.loadPendingRequestCount()
                    that.loadContactList(1, true)
                } else {
                    wx.showModal({
                        title: '提示',
                        content: res.data.result || '操作失败',
                        showCancel: false
                    })
                }
            },
            fail: err => {
                console.error('处理好友申请失败:', err)
            }
        })
    },

    deleteFriend(e) {
        var that = this
        var customer_id = e.currentTarget.dataset.customer_id
        var is_friend = e.currentTarget.dataset.is_friend
        // 只有已添加的好友才能删除
        if (is_friend != 1) return
        wx.showModal({
            title: '提示',
            content: '确定删除该好友吗？删除后将不再显示在消息列表中。',
            success: function (res) {
                if (res.confirm) {
                    wx.request({
                        url: app.globalData.deleteFriend,
                        data: {
                            customer_id: app.globalData.customerInf.id,
                            friend_id: customer_id,
                        },
                        method: 'POST',
                        dataType: 'json',
                        header: { 'content-type': 'application/json' },
                        success: function (res2) {
                            if (res2.data.code == 1000) {
                                wx.showToast({ title: '已删除', icon: 'success' })
                                // 更新本地数据：恢复为"添加"状态
                                var contactList = that.data.contactList
                                for (var i = 0; i < contactList.length; i++) {
                                    if (contactList[i].customer_id == customer_id) {
                                        contactList[i].is_friend = 0
                                        contactList[i].sent_pending_request_id = 0
                                        contactList[i].received_pending_request_id = 0
                                        contactList[i].last_request_status = -1
                                        break
                                    }
                                }
                                that.setData({ contactList: contactList })
                                // 刷新聊天列表（该好友不再显示）
                                that.initMsg(true)
                            } else {
                                wx.showModal({
                                    title: '提示',
                                    content: res2.data.result || '删除失败',
                                    showCancel: false
                                })
                            }
                        },
                        fail: function (err) {
                            console.error('删除好友失败:', err)
                        }
                    })
                }
            }
        })
    },

    loadPendingRequestCount() {
        var that = this
        wx.request({
            url: app.globalData.selectFriendRequests,
            data: {
                receiver_id: app.globalData.customerInf.id,
            },
            method: 'POST',
            dataType: 'json',
            header: {
                'content-type': 'application/json'
            },
            success: res => {
                if (res.data.code == 1000) {
                    var data = res.data.data || {}
                    that.setData({
                        pendingRequestCount: data.pendingCount || 0
                    })
                }
            }
        })
    },

    setRemark(e) {
        var that = this
        var item = e.currentTarget.dataset.item
        wx.showModal({
            title: '设置备注',
            editable: true,
            placeholderText: '请输入备注名称',
            content: item.remark || '',
            success: res => {
                if (res.confirm && res.content !== undefined) {
                    var remark = res.content || ''
                    wx.request({
                        url: app.globalData.updateFriendRemark,
                        data: {
                            customer_id: app.globalData.customerInf.id,
                            friend_id: item.customer_id,
                            remark: remark,
                        },
                        method: 'POST',
                        dataType: 'json',
                        header: {
                            'content-type': 'application/json'
                        },
                        success: res2 => {
                            if (res2.data.code == 1000) {
                                wx.showToast({ title: '备注设置成功', icon: 'success' })
                                // 更新 msgList 中对应项的 remark
                                var msgList = that.data.msgList
                                for (var i = 0; i < msgList.length; i++) {
                                    if (msgList[i].customer_id == item.customer_id) {
                                        msgList[i].remark = remark
                                        break
                                    }
                                }
                                that.setData({ msgList: msgList })
                            } else {
                                wx.showModal({
                                    title: '提示',
                                    content: res2.data.result || '设置失败',
                                    showCancel: false
                                })
                            }
                        },
                        fail: err2 => {
                            console.error('设置备注失败:', err2)
                        }
                    })
                }
            }
        })
    },

    chatWithCustDetail(e) {
        // 点击进入会话时，立即清除该会话的未读红点（乐观更新）
        var item = e.currentTarget.dataset.item;
        var msgList = this.data.msgList;
        var total_is_not_read_count = this.data.total_is_not_read_count;
        for (var i = 0; i < msgList.length; i++) {
            if (msgList[i].customer_id == item.customer_id) {
                if (msgList[i].lstWechatMsgRecord && msgList[i].lstWechatMsgRecord.length > 0) {
                    var unreadCount = msgList[i].lstWechatMsgRecord[0].is_not_read_count || 0;
                    total_is_not_read_count -= unreadCount;
                    msgList[i].lstWechatMsgRecord[0].is_not_read_count = 0;
                }
                break;
            }
        }
        this.setData({
            msgList: msgList,
            total_is_not_read_count: Math.max(0, total_is_not_read_count),
        });
        wx.navigateTo({
            url: '../chatWithCustDetail/chatWithCustDetail?custInfo=' + JSON.stringify(item),
        })
    },

    toHistoryActivity() {
        wx.navigateTo({
            url: '/pages/mall/pages/themedating/history/history'
        })
    },

    toCustomerService() {
        wx.navigateTo({
            url: '/pages/module_others/pages/customerService/customerService'
        })
    },

    toCreateGroup() {
        wx.navigateTo({
            url: '/pages/module_others/pages/createGroup/createGroup'
        })
    },

    returnBack() {
        wx.navigateBack({
            delta: 0,
        })
    },
    onChooseAvatar(e) {
        console.log(e)
        var that=this;

        const { avatarUrl } = e.detail 
        this.setData({
          avatarUrl,
        });
        that.upLoadAvatarUrl();



      },
      getPhoneNumber (e) {
        console.log(e);
        console.log(e.detail.code)
        var that = this
        wx.login({
        success: function (res) {
            if (res.code) {
            var code = res.code
            wx.request({
                url: app.globalData.allUrl.QGQCPhoneServlet,
                data: {
                code: code,
                encryptedData: e.detail.encryptedData,
                iv: e.detail.iv,
                wechatAppId: app.globalData.wechatAppId,
                },
                dataType:'json',
                header: {
                    //'content-type': 'application/x-www-form-urlencoded;charset=utf-8' // 默认值
                    'content-type': 'application/json'
                  },
                method: 'POST',
                success: function (res) {

                console.log(res)
                if (res.errMsg == 'request:ok') {
                    if (res.data.code!=1000) {
                        wx.showModal({
                            title: '提示',
                            content: '请重试',
                            showCancel: false,
                            confirmText: '好的'
                        })
                        return;
                    }
                    that.setData({
                        phone: res.data.data.phoneNumber
                    })

                    var data={
                        openid: app.globalData.openid,
                        phone:res.data.data.phoneNumber
                    }
                    var url=app.globalData.updateCustomerPhoneByOpenId;
                    that.updateCustomerByOpenId(data,url);
    
                } else {
                    wx.showModal({
                    title: '错误',
                    content: '获取失败',
                    })
                }
                }
            })
            }
        }
        })

      },
      upLoadAvatarUrl(){
        //更改头像
        var that=this;
        var avatarUrl=this.data.avatarUrl;
        if(avatarUrl==''){
            return;
        }
        //先上传再修改
        wx.showLoading({
          title: '上传头像中',
        })
        wx.uploadFile({ //照片上传 
            url: app.globalData.UploadAliYunFile,
            filePath: avatarUrl,
            name: 'file',
            success(res) { //照片上传成功后再写库
            let result = JSON.parse(res.data);
            if (result.lst[0].success) {

                let avUrl = result.lst[0].url;
                console.log(avUrl);

                var data={
                    openid: app.globalData.openid,
                    avatarUrl:avUrl
                }
                var url=app.globalData.updateCustomerAvatarUrlByOpenId;
                that.updateCustomerByOpenId(data,url);

                // var data = {
                // avatarUrl: list,
                // name: that.data.nickName,
                // openId: app.globalData.openid,
                // }
                // wx.request({
                // url: app.globalData.UpdateCustomerByOpenId_Url,
                // data: JSON.stringify(data),
                // method: 'POST',
                // success: res => {
                //         that.setData({
                //         isShow: false
                //         },()=>{
                //         wx.setStorageSync('userInfoName', that.data.nickName)
                //         app.getCustomerInfo(app.globalData.openid)
                //         that.refreshAvatar()
                //         })
                //         wx.hideLoading();
                // }
                // })
            } else {
                wx.showModal({
                title: '提示',
                content: '网络异常，请重试',
                showCancel: false,
                })
                wx.hideLoading();
                return;
            }
            },
            fail: res => {
                wx.showModal({
                    title: '提示',
                    content: '网络异常，请重试',
                    showCancel: false,
                })
                wx.hideLoading();
                return;
            },
            complete:res=>{
                wx.hideLoading();
            }
        })

      },
      updateCustomerByOpenId(data,url){
         //avatarUrl  name phone  更新接口 
         var that =this;
         wx.showLoading("提交中");
            wx.request({
                //url: app.globalData.UpdateCustomerByOpenId_Url,
                url:url,
                data: data,
                method: 'POST',
                dataType:'json',
                success: res => {
                        console.log(res);
                        if(res.data.code==1000){
                            //成功
                            that.selectCustomerInfByOpenIdNew();
                            console.log("成功")
                        }else{
                            wx.showToast({
                              title: '失败'+res.data.result,
                            })
                        }
                        //获取头像等信息     
                },
                complete:res=>{
                    wx.hideLoading();
                }
            });

      },
      selectCustomerInfByOpenIdNew(){
        console.log("selectCustomerInfByOpenIdNew");
        var data={
            openid: app.globalData.openid,
        }
        var that=this;
            wx.request({
                //url: app.globalData.UpdateCustomerByOpenId_Url,
                url:app.globalData.selectCustomerInfByOpenIdNew,
                data: data,
                method: 'POST',
                dataType:'json',
                success: res => {
                        console.log(res);
                        if(res.data.code==1000){
                            //成功
                            console.log("成功")
                            var phone=res.data.data.phone;
                            var name =res.data.data.name;
                            var avatarUrl=res.data.data.avatarUrl;

                            if(phone&&phone.length>5){
                                that.setData({
                                    phone:phone,
                                })
                            }
                            if(name&&name.length>0){
                                that.setData({
                                    nickname:name,
                                })
                            }
                            if(avatarUrl&&avatarUrl.length>10){
                                that.setData({
                                    avatarUrl:avatarUrl,
                                })
                            }
                            

                        }else{
                            wx.showToast({
                              title: '失败'+res.data.result,
                            })
                        }
                        //获取头像等信息     
                },
                complete:res=>{
                 
                }
            });

      },
      getTmpNickNameValue(e){
        //获取输入框的值
        console.log("getTmpNickNameValue:")
        console.log(e.detail) 
        var value=e.detail.value;
        if(value){
            this.setData({
                tmp_nick_name:value,
            })

        }else{
            this.setData({
                tmp_nick_name:'',
            })
        }
      },
      saveNickName(e){

          var that=this;
          console.log(e)
          var tmp_nick_name=this.data.tmp_nick_name;
         
          if(tmp_nick_name){
            var data={
                openid: app.globalData.openid,
                name:tmp_nick_name
            }
            var url=app.globalData.updateCustomerNameByOpenId;
            that.updateCustomerByOpenId(data,url);
          }
      },

    // 跳转到设置页面
    goToSettings() {
        wx.navigateTo({
            url: '../setUp/setUp',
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
        // 每次页面显示时刷新会话列表
        this.initMsg();
        // 重新注册 TIM 监听（从详情页返回时，详情页会把回调清掉）
        this._setupTIMListener();
        // 加载好友申请数量（Tab 红点）
        this.loadPendingRequestCount();
        // 如果在通讯录 tab，也刷新通讯录列表（含好友申请）
        if (this.data.pageIndex == 1) {
            this.loadContactList(1, true);
        }
    },

    onHide() {

    },

    /**
     * 生命周期函数--监听页面卸载
     */
    onUnload() {
        this._removeTIMListener();
    },

    /**
     * 页面相关事件处理函数--监听用户下拉动作
     */
    onPullDownRefresh() {
        // 下拉刷新：完整刷新（带 loading），刷新完成后停止下拉动画
        var that = this;
        this.initMsg();
        // initMsg 是异步的，简单延时后停止下拉动画
        setTimeout(function () {
            wx.stopPullDownRefresh();
        }, 1500);
    },

    // ============================================================
    // TIM 即时通信 - 消息监听（替代原 WebSocket 实时推送）
    // ============================================================

    // 注册 TIM 新消息回调，收到消息后刷新会话列表并通知详情页
    _setupTIMListener() {
        var that = this;

        // 确保 TIM 已初始化（app.js onLaunch 中已调用，此处兜底）
        if (!app.globalData.TIM_instance) {
            console.log('⏳ TIM: 实例不存在，触发初始化...');
            app.initTIMSDK();
        } else if (!app.globalData.TIM_ready) {
            console.log('⏳ TIM: 实例存在但尚未登录完成，等待登录...');
        }

        // 注册全局回调（无论是否就绪都先注册，登录完成后消息照样收）
        app.globalData.TIM_onMessageReceived = function (newMessages) {
            console.log('📨 chatWithCust: TIM 收到 ' + newMessages.length + ' 条新消息');
            for (var i = 0; i < newMessages.length; i++) {
                var msg = newMessages[i];
                var senderID = msg.from;
                var receiverID = msg.to;
                that.selectWechatMsgRecord_Last('C2C', senderID, receiverID);
            }
            that.initMsg(true);

            // 如果当前在聊天详情页，通知详情页刷新消息列表
            var pages = getCurrentPages();
            var curPage = pages[pages.length - 1];
            if (curPage && curPage.route && curPage.route.indexOf('chatWithCustDetail') >= 0) {
                curPage.getNewData();
            }

            // 收到消息时声音+震动提醒
            app.notifyNewMessage();
        };

        console.log('✅ TIM: 消息监听已注册（实时同步主通道）');
    },

    // 清理 TIM 回调（页面卸载时）
    _removeTIMListener() {
        if (app.globalData.TIM_onMessageReceived) {
            app.globalData.TIM_onMessageReceived = null;
            console.log('🧹 TIM: 消息监听已移除');
        }
    },

    /**
     * 页面上拉触底事件的处理函数
     */
    onReachBottom() {
        this.loadNextMsgPage();
    },

    /**
     * 用户点击右上角分享
     */
    onShareAppMessage() {

    }
})
