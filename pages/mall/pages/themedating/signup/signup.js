const themeApi = require('../themeApi')
const app = getApp()

Page({
  data: {
    activityId: '',
    activityNo: '',
    activityType: '',
    activityName: '',
    activityDateStart: '',
    activityDateEnd: '',
    activityAddress: '',
    activityRule: '',
    activityPrice: 0,
    priceMale: 0,
    priceFemale: 0,
    signupName: '',
    signupGender: 1,
    signupAge: '',
    signupPhone: '',
    occupation: '',
    education: '',
    idCardNo: '',
    idCardFrontImg: '',
    idCardBackImg: '',
    avatarPhoto: '',
    selfIntro: '',
    uploadingFront: false,
    uploadingBack: false,
    uploadingAvatar: false,
    agreed: false
  },

  onLoad(options) {
    const { activityId, activityNo, activityName, activityTime, activityDateEnd, activityAddress, priceMale, priceFemale, activityType, activityRule } = options
    const pm = parseFloat(priceMale) || 0
    const pf = parseFloat(priceFemale) || 0
    this.setData({
      activityId: activityId || '',
      activityNo: decodeURIComponent(activityNo || ''),
      activityType: activityType || '',
      activityName: decodeURIComponent(activityName || ''),
      activityDateStart: decodeURIComponent(activityTime || ''),
      activityDateEnd: decodeURIComponent(activityDateEnd || ''),
      activityAddress: decodeURIComponent(activityAddress || ''),
      activityRule: decodeURIComponent(activityRule || ''),
      priceMale: pm,
      priceFemale: pf,
      activityPrice: pm
    })
    console.log('customerId:', app.globalData.customerInf && app.globalData.customerInf.id)
    themeApi.login().catch(() => {})
  },

  fetchLatestIntro() {
    themeApi.request({ url: '/signup/my/latestIntro', method: 'GET' }).then(res => {
      if (res && res.code === 200 && res.data && res.data.selfIntro) {
        this.setData({ selfIntro: res.data.selfIntro })
      }
    }).catch(() => {})
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value })
  },

  goDetail() {
    const { activityNo } = this.data
    if (!activityNo) return
    wx.navigateTo({ url: `../detail/detail?activityNo=${encodeURIComponent(activityNo)}` })
  },

  onGenderChange(e) {
    const gender = parseInt(e.detail.value) + 1
    const price = gender === 1 ? this.data.priceMale : this.data.priceFemale
    this.setData({ signupGender: gender, activityPrice: price })
  },

  toggleAgree() {
    this.setData({ agreed: !this.data.agreed })
  },

  // 使用微信快捷填充（从已登录用户信息一键填充）
  onFillByWechat() {
    var that = this
    var app = getApp()
    var info = app.globalData && app.globalData.customerInf
    if (!info) {
      wx.showToast({ title: '用户信息未加载，请稍后重试', icon: 'none' })
      return
    }
    var updates = {}
    if (info.name) {
      updates.signupName = info.name
    }
    if (info.phone) {
      updates.signupPhone = info.phone
    }
    if (info.avatarUrl || info.avatar_url) {
      updates.avatarPhoto = info.avatarUrl || info.avatar_url
    }
    if (!updates.signupName && app.globalData.user_name) {
      updates.signupName = app.globalData.user_name
    }
    if (!updates.signupPhone && app.globalData.user_phone) {
      updates.signupPhone = app.globalData.user_phone
    }
    that.setData(updates)
    var filled = []
    if (updates.signupName) filled.push('姓名')
    if (updates.signupPhone) filled.push('手机号')
    if (updates.avatarPhoto) filled.push('头像')
    if (filled.length > 0) {
      wx.showToast({ title: '已填充：' + filled.join('、'), icon: 'success', duration: 2000 })
    } else {
      wx.showToast({ title: '暂无可用信息', icon: 'none' })
    }
  },


  // 使用默认信息快捷填充
  onFillByDefault() {
    var that = this
    themeApi.request({ url: '/default/get', method: 'GET' }).then(res => {
      if (res && res.code === 200 && res.data) {
        var d = res.data
        var updates = {}
        if (d.signupName) updates.signupName = d.signupName
        if (d.signupGender) updates.signupGender = d.signupGender
        if (d.signupAge) updates.signupAge = String(d.signupAge)
        if (d.signupPhone) updates.signupPhone = d.signupPhone
        if (d.occupation) updates.occupation = d.occupation
        if (d.education) updates.education = d.education
        if (d.idCardNo) updates.idCardNo = d.idCardNo
        if (d.idCardFrontImg) updates.idCardFrontImg = d.idCardFrontImg
        if (d.idCardBackImg) updates.idCardBackImg = d.idCardBackImg
        if (d.avatarPhoto) updates.avatarPhoto = d.avatarPhoto
        if (d.selfIntro) updates.selfIntro = d.selfIntro
        that.setData(updates)
        wx.showToast({ title: '默认信息已填充', icon: 'success' })
      } else {
        wx.showToast({ title: '暂无默认信息', icon: 'none' })
      }
    }).catch(() => {
      wx.showToast({ title: '获取默认信息失败', icon: 'none' })
    })
  },

  uploadImage(type, dataKey, loadingKey) {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: res => {
        this.setData({ [loadingKey]: true })
        // 确保 token 有效再上传
        themeApi.login().then(() => {
          return themeApi.upload({ filePath: res.tempFiles[0].tempFilePath, type })
        }).then(url => {
          this.setData({ [dataKey]: url })
        }).catch(() => {
          wx.showToast({ title: '上传失败，请重试', icon: 'none' })
        }).finally(() => {
          this.setData({ [loadingKey]: false })
        })
      }
    })
  },

  uploadIdCardFront() { this.uploadImage('idcard_front', 'idCardFrontImg', 'uploadingFront') },
  uploadIdCardBack()  { this.uploadImage('idcard_back',  'idCardBackImg',  'uploadingBack') },
  uploadAvatar()      { this.uploadImage('avatar',       'avatarPhoto',    'uploadingAvatar') },

  onSubmit() {
    const d = this.data
    const isTravel = String(d.activityType) === '2'
    if (!d.agreed)       return wx.showToast({ title: '请先同意活动协议', icon: 'none' })
    if (!d.activityId)   return wx.showToast({ title: '活动信息缺失，请返回重新进入', icon: 'none' })
    if (!d.signupName)   return wx.showToast({ title: '请输入姓名', icon: 'none' })
    if (!/^1\d{10}$/.test(d.signupPhone)) return wx.showToast({ title: '请输入正确的手机号', icon: 'none' })
    if (!d.signupAge || isNaN(parseInt(d.signupAge))) return wx.showToast({ title: '请输入年龄', icon: 'none' })
    if (isTravel) {
      if (!d.idCardNo) return wx.showToast({ title: '请输入身份证号', icon: 'none' })
      if (!/^\d{17}[\dXx]$/.test(d.idCardNo)) return wx.showToast({ title: '身份证号格式不正确', icon: 'none' })
      if (!d.idCardFrontImg) return wx.showToast({ title: '请上传身份证正面', icon: 'none' })
      if (!d.idCardBackImg)  return wx.showToast({ title: '请上传身份证反面', icon: 'none' })
    }
    if (!d.avatarPhoto) return wx.showToast({ title: '请上传本人照片', icon: 'none' })

    wx.showLoading({ title: '提交中...' })
    console.log('customerId:', getApp().globalData.customerInf && getApp().globalData.customerInf.id)

    themeApi.request({
      url: '/signup/add',
      method: 'POST',
      data: {
        activityId:     d.activityId,
        activityNo:     d.activityNo,
        userId:         themeApi.getOpenId(),
        signupName:     d.signupName,
        signupGender:   d.signupGender,
        signupAge:      parseInt(d.signupAge),
        signupPhone:    d.signupPhone,
        occupation:     d.occupation,
        education:      d.education,
        idCardNo:       isTravel ? d.idCardNo : null,
        idCardFrontImg: isTravel ? d.idCardFrontImg : null,
        idCardBackImg:  isTravel ? d.idCardBackImg : null,
        avatarPhoto:    d.avatarPhoto,
        selfIntro:      d.selfIntro,
        customerId:     app.globalData.customerInf.id
      }
    }).then(res => {
      wx.hideLoading()
      if (res && res.code === 200) {
        wx.showToast({ title: '报名成功', icon: 'success' })
        // 仅当用户没有默认信息时才询问是否保存
        var that = this
        var d2 = this.data
        themeApi.request({ url: '/default/get', method: 'GET' }).then(function(checkRes) {
          if (checkRes && checkRes.code === 200 && checkRes.data) {
            // 已有默认信息，不再询问，直接返回
            wx.navigateBack()
          } else {
            // 没有默认信息，询问是否保存
            wx.showModal({
              title: '提示',
              content: '是否将本次填写的信息保存为默认信息？',
              success: function (modalRes) {
                if (modalRes.confirm) {
                  themeApi.request({
                    url: '/default/save',
                    method: 'POST',
                    data: {
                      signupName: d2.signupName,
                      signupGender: d2.signupGender,
                      signupAge: d2.signupAge ? parseInt(d2.signupAge) : null,
                      signupPhone: d2.signupPhone,
                      occupation: d2.occupation,
                      education: d2.education,
                      idCardNo: d2.idCardNo || null,
                      idCardFrontImg: d2.idCardFrontImg || null,
                      idCardBackImg: d2.idCardBackImg || null,
                      avatarPhoto: d2.avatarPhoto,
                      selfIntro: d2.selfIntro
                    }
                  })
                }
                wx.navigateBack()
              }
            })
          }
        }).catch(function() {
          // 检查失败时仍然询问
          wx.showModal({
            title: '提示',
            content: '是否将本次填写的信息保存为默认信息？',
            success: function (modalRes) {
              if (modalRes.confirm) {
                themeApi.request({
                  url: '/default/save',
                  method: 'POST',
                  data: {
                    signupName: d2.signupName,
                    signupGender: d2.signupGender,
                    signupAge: d2.signupAge ? parseInt(d2.signupAge) : null,
                    signupPhone: d2.signupPhone,
                    occupation: d2.occupation,
                    education: d2.education,
                    idCardNo: d2.idCardNo || null,
                    idCardFrontImg: d2.idCardFrontImg || null,
                    idCardBackImg: d2.idCardBackImg || null,
                    avatarPhoto: d2.avatarPhoto,
                    selfIntro: d2.selfIntro
                  }
                })
              }
              wx.navigateBack()
            }
          })
        })
      } else {
        wx.showToast({ title: res && res.msg || '报名失败，请重试', icon: 'none' })
      }
    }).catch(() => {
      wx.hideLoading()
      wx.showToast({ title: '网络异常，请重试', icon: 'none' })
    })
  }
})
