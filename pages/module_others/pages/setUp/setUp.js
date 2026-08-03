// pages/module_others/pages/setUp/setUp.js
const app = getApp()

Page({
  data: {
    presetSoundList: [
      { id: 'preset_ding', name: '叮 — 清脆单音', path: '/audio/preset/01_ding.wav' },
      { id: 'preset_dingdong', name: '叮咚 — 双音提醒', path: '/audio/preset/02_dingdong.wav' },
      { id: 'preset_tritone', name: '三连音 — 欢快提醒', path: '/audio/preset/03_tritone.wav' },
      { id: 'preset_soft', name: '轻柔 — 短促轻响', path: '/audio/preset/04_soft.wav' },
      { id: 'preset_classic', name: '经典 — 手机风格', path: '/audio/preset/05_classic.wav' },
    ],
    customSoundList: [],
    selectedSoundId: '',
    soundPlayingId: '',
    isSoundPlaying: false,
    previewAudioCtx: null,
  },

  onLoad: function() {
    this.loadSoundSettings();
  },

  onUnload: function() {
    this._stopPreview();
  },

  // ============================================================
  // 自定义提示音
  // ============================================================

  loadSoundSettings() {
    try {
      var soundList = wx.getStorageSync('customSoundList') || [];
      var selectedId = wx.getStorageSync('selectedSoundId') || '';
      this.setData({
        customSoundList: soundList,
        selectedSoundId: selectedId,
      });
    } catch (e) {
      console.log('加载提示音设置失败:', e);
    }
  },

  formatDuration(seconds) {
    if (!seconds || isNaN(seconds)) return '00:00';
    var m = Math.floor(seconds / 60);
    var s = Math.floor(seconds % 60);
    return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
  },

  chooseSoundFromPhone() {
    var that = this;
    wx.chooseMedia({
      count: 1,
      mediaType: ['audio'],
      sourceType: ['album'],
      success: function (res) {
        var file = res.tempFiles[0];
        if (file.size > 2 * 1024 * 1024) {
          wx.showToast({ title: '文件不能超过2MB', icon: 'none' });
          return;
        }
        var ext = file.tempFilePath.split('.').pop() || 'mp3';
        var name = '音频_' + Date.now() + '.' + ext;
        var duration = file.duration || 0;
        that.saveCustomSound(file.tempFilePath, name, duration);
      },
      fail: function (err) {
        if (err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择文件失败', icon: 'none' });
        }
      }
    });
  },

  saveCustomSound(tempPath, name, duration) {
    var that = this;
    wx.showLoading({ title: '保存中...' });
    var fs = wx.getFileSystemManager();
    var savedDir = wx.env.USER_DATA_PATH + '/notify_sounds';
    var savedPath = savedDir + '/sound_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
    try {
      fs.accessSync(savedDir);
    } catch (e) {
      try { fs.mkdirSync(savedDir, true); } catch (e2) {}
    }
    fs.saveFile({
      tempFilePath: tempPath,
      filePath: savedPath,
      success: function (res) {
        wx.hideLoading();
        var soundItem = {
          id: 'sound_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8),
          name: name,
          path: res.savedFilePath,
          duration: duration || 0,
          durationText: that.formatDuration(duration || 0),
          size: 0,
          createTime: Date.now(),
        };
        var soundList = that.data.customSoundList.slice();
        soundList.push(soundItem);
        that.setData({ customSoundList: soundList });
        wx.setStorageSync('customSoundList', soundList);
        if (!that.data.selectedSoundId) {
          that.setData({ selectedSoundId: soundItem.id });
          wx.setStorageSync('selectedSoundId', soundItem.id);
        }
        wx.showToast({ title: '提示音已保存', icon: 'success' });
      },
      fail: function (err) {
        wx.hideLoading();
        wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      }
    });
  },

  selectSound(e) {
    var soundId = e.currentTarget.dataset.id || '';
    console.log('🎵 selectSound: soundId =', soundId);
    this.setData({ selectedSoundId: soundId });
    wx.setStorageSync('selectedSoundId', soundId);
    // 确认写入成功
    var verify = wx.getStorageSync('selectedSoundId');
    console.log('🎵 写入后验证 selectedSoundId =', verify);
    wx.showToast({ title: soundId ? '已切换提示音' : '已切换为默认提示音', icon: 'success' });
  },

  previewSound(e) {
    var that = this;
    var soundId = e.currentTarget.dataset.id;
    var soundPath = e.currentTarget.dataset.path;
    if (this.data.soundPlayingId === soundId && this.data.isSoundPlaying) {
      this._stopPreview();
      return;
    }
    this._stopPreview();
    var ctx = wx.createInnerAudioContext();
    ctx.src = soundPath;
    ctx.autoplay = true;
    ctx.onPlay(function () {
      that.setData({ soundPlayingId: soundId, isSoundPlaying: true, previewAudioCtx: ctx });
    });
    ctx.onEnded(function () {
      that.setData({ soundPlayingId: '', isSoundPlaying: false });
      ctx.destroy();
    });
    ctx.onStop(function () {
      that.setData({ soundPlayingId: '', isSoundPlaying: false });
      ctx.destroy();
    });
    ctx.onError(function (res) {
      that.setData({ soundPlayingId: '', isSoundPlaying: false });
      ctx.destroy();
      wx.showToast({ title: '播放失败，文件可能已损坏', icon: 'none' });
    });
  },

  _stopPreview() {
    if (this.data.previewAudioCtx) {
      try { this.data.previewAudioCtx.stop(); this.data.previewAudioCtx.destroy(); } catch (e) {}
    }
    this.setData({ soundPlayingId: '', isSoundPlaying: false, previewAudioCtx: null });
  },

  deleteSound(e) {
    var that = this;
    var soundId = e.currentTarget.dataset.id;
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个提示音吗？',
      success: function (res) {
        if (res.confirm) {
          var soundList = that.data.customSoundList.slice();
          var targetItem = null;
          for (var i = 0; i < soundList.length; i++) {
            if (soundList[i].id === soundId) { targetItem = soundList[i]; soundList.splice(i, 1); break; }
          }
          if (targetItem && targetItem.path) {
            try { wx.getFileSystemManager().unlinkSync(targetItem.path); } catch (e) {}
          }
          that.setData({ customSoundList: soundList });
          wx.setStorageSync('customSoundList', soundList);
          if (that.data.selectedSoundId === soundId) {
            that.setData({ selectedSoundId: '' });
            wx.setStorageSync('selectedSoundId', '');
          }
          if (that.data.soundPlayingId === soundId) {
            that._stopPreview();
          }
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

});
