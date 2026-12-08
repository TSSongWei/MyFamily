/* 家序 — 演示数据（全部为虚构内容与示例链接） */
(function () {
  'use strict';

  function isoOffset(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  const IMG = {
    family: 'https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1100&q=82',
    girl: 'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=1000&q=82',
    paint: 'https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=1000&q=82',
    baby: 'https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1000&q=82',
    beach: 'https://images.unsplash.com/photo-1472162072942-cd5147eb3902?auto=format&fit=crop&w=1100&q=82',
    birthday: 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=1000&q=82'
  };

  const members = [
    {
      id: 'me', name: '林序', relation: '我', sub: '家庭管理员', initial: '序',
      color: '#36624F', soft: '#DCE9DF', birthday: '1992-04-18', role: 'owner',
      storage: 52, joined: '2024.01.12'
    },
    {
      id: 'spouse', name: '周屿', relation: '爱人', sub: '共同管理员', initial: '屿',
      color: '#56728F', soft: '#E8EFF5', birthday: '1990-09-07', role: 'admin',
      storage: 45, joined: '2024.01.12'
    },
    {
      id: 'manman', name: '周小满', relation: '女儿', sub: '5 岁 5 个月', initial: '满',
      color: '#A96547', soft: '#F5E6DB', birthday: '2021-06-12', role: 'viewer',
      storage: 88, joined: '2024.01.12', isChild: true
    },
    {
      id: 'anan', name: '周予安', relation: '儿子', sub: '1 岁 2 个月', initial: '安',
      color: '#93773D', soft: '#F4EDDB', birthday: '2025-10-05', role: 'viewer',
      storage: 61, joined: '2025.10.08', isChild: true
    },
    {
      id: 'father', name: '林建国', relation: '父亲', sub: '家庭成员', initial: '林',
      color: '#68765F', soft: '#E9EDE6', birthday: '1963-02-26', role: 'member',
      storage: 21, joined: '2025.02.19'
    },
    {
      id: 'family', name: '全家共享', relation: '共同资料', sub: '所有人可见', initial: '家',
      color: '#7B6D59', soft: '#EFEAE1', birthday: '', role: 'shared',
      storage: 45, joined: '2024.01.12'
    }
  ];

  const categories = [
    { id: 'docs', name: '证件档案', short: '证件', glyph: '证', color: '#3E6E58', soft: '#E6EFE8' },
    { id: 'health', name: '医疗健康', short: '医疗', glyph: '医', color: '#B8694A', soft: '#F5E7DE' },
    { id: 'growth', name: '教育成长', short: '成长', glyph: '长', color: '#A4853F', soft: '#F4EDDB' },
    { id: 'media', name: '照片影像', short: '影像', glyph: '影', color: '#5B7695', soft: '#E8EEF4' },
    { id: 'finance', name: '财务资产', short: '财务', glyph: '财', color: '#7C6A58', soft: '#EFE9E1' },
    { id: 'work', name: '工作资料', short: '工作', glyph: '职', color: '#5A6873', soft: '#EAEEF0' },
    { id: 'life', name: '家庭生活', short: '生活', glyph: '家', color: '#7B866A', soft: '#EDF0E8' }
  ];

  function baidu(n, code, files) {
    return {
      url: 'https://pan.baidu.com/s/1Jx' + String(n).padStart(3, '0') + 'FvDemo',
      code: code,
      files: files || 1
    };
  }

  const assets = [
    {
      id: 'a01', title: '小满的出生医学证明', categoryId: 'docs', ownerId: 'manman', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-18), eventDate: '2021-06-12',
      expiry: null, tags: ['出生', '医院', '原件扫描'], source: 'baidu',
      baidu: baidu(1, 'm7x2', 3), size: '8.6 MB', views: 28,
      description: '出生医学证明原件正反面扫描，以及医院出院小结。原件放在主卧文件柜第二层。'
    },
    {
      id: 'a02', title: '全家福 · 2026 春节', categoryId: 'media', ownerId: 'family', space: 'life',
      type: 'photo', format: 'JPG', createdAt: isoOffset(-1), eventDate: '2026-02-17',
      expiry: null, tags: ['全家福', '春节', '外公外婆'], source: 'baidu',
      baidu: baidu(2, 'c9k4', 128), size: '128 张', views: 64, thumb: IMG.family,
      description: '今年在外公家拍的全家福，共 128 张原图。已按拍摄日期整理，包含两段烟花视频。'
    },
    {
      id: 'a03', title: '小满第一天上幼儿园', categoryId: 'growth', ownerId: 'manman', space: 'life',
      type: 'video', format: 'MP4', createdAt: isoOffset(-4), eventDate: '2026-09-01',
      expiry: null, tags: ['开学', '第一次', '视频'], source: 'baidu',
      baidu: baidu(3, 'v3p8', 2), size: '1.2 GB', views: 41, thumb: IMG.girl,
      description: '在幼儿园门口拍的 3 分钟视频。小满背着小黄书包，进门前回头挥了两次手。'
    },
    {
      id: 'a04', title: '护照 · 林序', categoryId: 'docs', ownerId: 'me', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-18), eventDate: '2024-03-18',
      expiry: isoOffset(830), tags: ['护照', '出行', '证件'], source: 'vault',
      encrypted: { name: 'passport-linxu.fvault', size: '18 MB', files: 4 }, size: '18 MB', views: 12,
      description: '护照信息页、签证页和旧护照出入境章。加密包需要口令才能解密。'
    },
    {
      id: 'a05', title: '房屋不动产权证', categoryId: 'finance', ownerId: 'spouse', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-26), eventDate: '2019-10-22',
      expiry: null, tags: ['房产', '重要原件', '共同财产'], source: 'vault',
      encrypted: { name: 'property-certificate.fvault', size: '42 MB', files: 8 }, size: '42 MB', views: 19,
      description: '不动产权证、购房合同与契税发票扫描件。仅家庭管理员可获取签名下载链接。'
    },
    {
      id: 'a06', title: '小满的疫苗接种记录', categoryId: 'health', ownerId: 'manman', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-2), eventDate: '2026-06-08',
      expiry: isoOffset(33), tags: ['疫苗', '接种', '儿童保健'], source: 'baidu',
      baidu: baidu(6, 'y5t1', 6), size: '5.2 MB', views: 37,
      description: '接种证全部页面扫描。下一次接种：流感疫苗第二剂，记得提前在小程序预约。'
    },
    {
      id: 'a07', title: '2026 家庭综合保险', categoryId: 'finance', ownerId: 'me', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-9), eventDate: '2025-12-28',
      expiry: isoOffset(20), tags: ['保险', '续费', '家庭'], source: 'vault',
      encrypted: { name: 'family-insurance-2026.fvault', size: '12 MB', files: 5 }, size: '12 MB', views: 31,
      description: '一家四口的医疗险与意外险保单。12 月 28 日到期，续保时注意核对受益人信息。'
    },
    {
      id: 'a08', title: '小满幼儿园成长档案', categoryId: 'growth', ownerId: 'manman', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-12), eventDate: '2026-11-20',
      expiry: null, tags: ['幼儿园', '成长档案', '作品'], source: 'baidu',
      baidu: baidu(8, 'g2m9', 34), size: '76 MB', views: 22,
      description: '2026 秋季学期成长手册，含老师评语、手工作品和期末测评。'
    },
    {
      id: 'a09', title: '安安周岁纪念 · 抓周', categoryId: 'media', ownerId: 'anan', space: 'life',
      type: 'video', format: 'MP4', createdAt: isoOffset(-6), eventDate: '2026-10-05',
      expiry: null, tags: ['周岁', '抓周', '家庭视频'], source: 'baidu',
      baidu: baidu(9, 'z8r5', 46), size: '2.4 GB', views: 53, thumb: IMG.baby,
      description: '安安抓周全程记录，包含爷爷奶奶的视频祝福。原始素材 46 段，已按时间线排序。'
    },
    {
      id: 'a10', title: '2026 Q4 项目复盘', categoryId: 'work', ownerId: 'me', space: 'work',
      type: 'document', format: 'PPTX', createdAt: isoOffset(-1), eventDate: '2026-12-05',
      expiry: null, tags: ['项目复盘', '工作', 'Q4'], source: 'baidu',
      baidu: baidu(10, 'w4h7', 9), size: '48 MB', views: 8,
      description: '品牌升级项目复盘：目标、结果、预算执行与下季度计划。对外分享前请先脱敏。'
    },
    {
      id: 'a11', title: '劳动合同续签 · 周屿', categoryId: 'work', ownerId: 'spouse', space: 'work',
      type: 'document', format: 'PDF', createdAt: isoOffset(-30), eventDate: '2026-06-30',
      expiry: isoOffset(205), tags: ['劳动合同', '续签', '薪酬'], source: 'vault',
      encrypted: { name: 'labor-contract-zhouyu.fvault', size: '6 MB', files: 3 }, size: '6 MB', views: 6,
      description: '劳动合同、保密协议与竞业条款扫描件。仅供本人和共同管理员访问。'
    },
    {
      id: 'a12', title: '父母体检报告 · 2026', categoryId: 'health', ownerId: 'father', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-22), eventDate: '2026-09-16',
      expiry: null, tags: ['体检', '父亲', '健康'], source: 'baidu',
      baidu: baidu(12, 't6c2', 7), size: '22 MB', views: 14,
      description: '父亲年度体检报告。血压和血糖指标已用黄笔标出，复查预约在 12 月 18 日。'
    },
    {
      id: 'a13', title: '家电保修卡与说明书合集', categoryId: 'life', ownerId: 'family', space: 'life',
      type: 'archive', format: 'ZIP', createdAt: isoOffset(-46), eventDate: '2026-01-01',
      expiry: null, tags: ['家电', '保修', '说明书'], source: 'baidu',
      baidu: baidu(13, 'j1s4', 18), size: '156 MB', views: 9,
      description: '冰箱、洗衣机、洗碗机、扫地机器人和净水器的购买凭证与保修卡，报修时直接查。'
    },
    {
      id: 'a14', title: '小满的绘画作品集', categoryId: 'growth', ownerId: 'manman', space: 'life',
      type: 'photo', format: 'JPG', createdAt: isoOffset(-7), eventDate: '2026-08-12',
      expiry: null, tags: ['画画', '作品', '扫描'], source: 'baidu',
      baidu: baidu(14, 'p3k8', 62), size: '62 张', views: 27, thumb: IMG.paint,
      description: '2025—2026 年画作扫描，共 62 张。按时间编号，原稿收在客厅画册夹里。'
    },
    {
      id: 'a15', title: '结婚证 · 原件扫描', categoryId: 'docs', ownerId: 'family', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-26), eventDate: '2018-05-20',
      expiry: null, tags: ['结婚证', '共同资料'], source: 'vault',
      encrypted: { name: 'marriage-certificate.fvault', size: '24 MB', files: 2 }, size: '24 MB', views: 16,
      description: '结婚证内页双面扫描与合影原图。若办理签证或房产事项，可直接走签名链接下载。'
    },
    {
      id: 'a16', title: '安安的出生医学证明', categoryId: 'docs', ownerId: 'anan', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-15), eventDate: '2025-10-05',
      expiry: null, tags: ['出生', '医院', '原件扫描'], source: 'baidu',
      baidu: baidu(16, 'b5n3', 3), size: '7.8 MB', views: 11,
      description: '出生医学证明原件扫描和新生儿足印页。'
    },
    {
      id: 'a17', title: '车险保单 · 2026—2027', categoryId: 'finance', ownerId: 'spouse', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-11), eventDate: '2026-11-14',
      expiry: isoOffset(68), tags: ['车险', '保单', '续费'], source: 'baidu',
      baidu: baidu(17, 'x7q4', 4), size: '3.1 MB', views: 7,
      description: '交强险与商业车险保单，含道路救援电话。保单到期前 30 天会提醒续保。'
    },
    {
      id: 'a18', title: '大理亲子旅行 · 2026 夏', categoryId: 'media', ownerId: 'family', space: 'life',
      type: 'photo', format: 'JPG', createdAt: isoOffset(-3), eventDate: '2026-08-12',
      expiry: null, tags: ['旅行', '大理', '亲子'], source: 'baidu',
      baidu: baidu(18, 'd8f2', 214), size: '214 张', views: 72, thumb: IMG.beach,
      description: '洱海、喜洲和苍山的三天两夜。按日期分为 4 个相册，另有 6 段视频。'
    },
    {
      id: 'a19', title: '产品资料与报价索引', categoryId: 'work', ownerId: 'me', space: 'work',
      type: 'archive', format: 'ZIP', createdAt: isoOffset(-2), eventDate: '2026-11-28',
      expiry: null, tags: ['产品', '报价', '对外'], source: 'baidu',
      baidu: baidu(19, 's2v6', 26), size: '212 MB', views: 5,
      description: '常用产品手册、报价单与案例集。备注：报价单为 11 月版本，对外发送前确认最新价。'
    },
    {
      id: 'a20', title: '小满身高体重记录', categoryId: 'health', ownerId: 'manman', space: 'life',
      type: 'document', format: 'XLSX', createdAt: isoOffset(-8), eventDate: '2026-11-30',
      expiry: null, tags: ['生长曲线', '身高', '体重'], source: 'baidu',
      baidu: baidu(20, 'h9a1', 1), size: '32 KB', views: 18,
      description: '从 3 岁到现在的身高体重记录，附生长曲线图。下次测量：2027 年 3 月。'
    },
    {
      id: 'a21', title: '学位证与毕业证', categoryId: 'docs', ownerId: 'me', space: 'work',
      type: 'document', format: 'PDF', createdAt: isoOffset(-52), eventDate: '2015-06-30',
      expiry: null, tags: ['学历', '学位', '工作'], source: 'vault',
      encrypted: { name: 'diplomas-linxu.fvault', size: '36 MB', files: 4 }, size: '36 MB', views: 4,
      description: '本科与研究生阶段的毕业证、学位证及成绩单。入职背调或职称评审时使用。'
    },
    {
      id: 'a22', title: '小满舞蹈汇演 · 小星星', categoryId: 'growth', ownerId: 'manman', space: 'life',
      type: 'video', format: 'MP4', createdAt: isoOffset(-5), eventDate: '2026-06-01',
      expiry: null, tags: ['舞蹈', '汇演', '六一'], source: 'baidu',
      baidu: baidu(22, 'u4y9', 12), size: '860 MB', views: 33, thumb: IMG.birthday,
      description: '六一儿童节汇演完整版，小满在第三排中间。已剪出她的单人镜头版本，共 12 段。'
    },
    {
      id: 'a23', title: '家庭应急联系人卡', categoryId: 'life', ownerId: 'family', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-60), eventDate: '2026-01-08',
      expiry: null, tags: ['应急', '联系人', '常用'], source: 'baidu',
      baidu: baidu(23, 'e3k7', 2), size: '1.2 MB', views: 23,
      description: '物业、社区医院、孩子学校、常用维修和亲属电话。已打印两份，分别放在玄关和车里。'
    },
    {
      id: 'a24', title: '2025 年度家庭账单', categoryId: 'finance', ownerId: 'me', space: 'life',
      type: 'archive', format: 'ZIP', createdAt: isoOffset(-14), eventDate: '2025-12-31',
      expiry: null, tags: ['账单', '年度', '家庭财务'], source: 'vault',
      encrypted: { name: 'family-bills-2025.fvault', size: '68 MB', files: 14 }, size: '68 MB', views: 10,
      description: '全年家庭收支表、房贷还款记录与教育支出汇总。仅管理员可见。'
    },
    {
      id: 'a25', title: '临时居住登记凭证', categoryId: 'life', ownerId: 'family', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-70), eventDate: '2025-12-08',
      expiry: isoOffset(-12), tags: ['居住登记', '已过期'], source: 'baidu',
      baidu: baidu(25, 'r6d2', 1), size: '980 KB', views: 3,
      description: '旧的临时居住登记凭证，已过期。如仍需使用，请到社区服务中心重新办理。'
    },
    {
      id: 'a26', title: '旧护照 · 林序（已注销）', categoryId: 'docs', ownerId: 'me', space: 'life',
      type: 'document', format: 'PDF', createdAt: isoOffset(-40), eventDate: '2014-08-09',
      expiry: isoOffset(-40), tags: ['旧护照', '已注销', '出入境'], source: 'vault',
      encrypted: { name: 'passport-old-linxu.fvault', size: '106 MB', files: 12 }, size: '106 MB', views: 2,
      description: '已注销的旧护照扫描件，保留历史出入境记录备查。'
    }
  ];

  const growth = {
    manman: {
      memberId: 'manman', name: '小满', age: '5 岁 5 个月',
      hero: IMG.girl, cover: IMG.paint,
      intro: '爱画画、爱讲故事，也爱在出门前把全家人的鞋摆整齐。',
      stats: { records: 86, photos: 612, videos: 24, height: '112', weight: '19.2' },
      milestones: [
        {
          id: 'm1', date: isoOffset(-36), tag: '阅读', title: '第一次独立读完一本绘本',
          text: '晚上睡前，小满自己把《好饿的毛毛虫》从头读到尾，遇到不认识的字会停下来想一想。读完以后特别骄傲，要求我们“再听一遍”。',
          images: [IMG.girl], media: 4, link: 'https://pan.baidu.com/s/1JxGrowth01FvDemo'
        },
        {
          id: 'm2', date: isoOffset(-98), tag: '开学', title: '幼儿园中班开学日',
          text: '自己挑了黄色小雨靴，背着小书包一路走在前面。到了教室门口没有哭，只是郑重地和我们说“放学要第一个来”。',
          images: [IMG.paint, IMG.family], media: 12, link: 'https://pan.baidu.com/s/1JxGrowth02FvDemo'
        },
        {
          id: 'm3', date: isoOffset(-179), tag: '生日', title: '五岁生日 · 许了一个秘密愿望',
          text: '今年的蛋糕是小满自己选的草莓味。她说愿望不能说出来，但睡前悄悄告诉妈妈：“希望安安快点会走路，这样就可以一起追泡泡。”',
          images: [IMG.birthday], media: 28, link: 'https://pan.baidu.com/s/1JxGrowth03FvDemo'
        },
        {
          id: 'm4', date: isoOffset(-265), tag: '创作', title: '画下第一棵“全家树”',
          text: '树上画了五个人、一只猫和很多很多苹果。她说最上面的苹果是给爷爷留的，因为爷爷个子最高。',
          images: [IMG.paint], media: 7, link: 'https://pan.baidu.com/s/1JxGrowth04FvDemo'
        },
        {
          id: 'm5', date: isoOffset(-353), tag: '舞台', title: '第一次登台跳舞',
          text: '六一汇演《小星星》，上台前攥着裙角，音乐一响就笑得特别亮。完整视频和她的单人镜头都存进了网盘。',
          images: [IMG.birthday], media: 12, link: 'https://pan.baidu.com/s/1JxGrowth05FvDemo'
        }
      ]
    },
    anan: {
      memberId: 'anan', name: '安安', age: '1 岁 2 个月',
      hero: IMG.baby, cover: IMG.baby,
      intro: '正在努力学习走路，最喜欢姐姐的拨浪鼓和厨房里的锅铲。',
      stats: { records: 34, photos: 286, videos: 11, height: '78', weight: '10.4' },
      milestones: [
        {
          id: 'n1', date: isoOffset(-22), tag: '第一步', title: '松开手，走了五步',
          text: '在客厅地毯上第一次独立走了五步，最后一下扑进了姐姐怀里。姐姐比他还激动，喊了一整晚“安安会走路啦”。',
          images: [IMG.baby], media: 6, link: 'https://pan.baidu.com/s/1JxGrowth06FvDemo'
        },
        {
          id: 'n2', date: isoOffset(-64), tag: '生日', title: '一周岁 · 抓周抓到小画笔',
          text: '在桌上犹豫了很久，先摸了小汽车，最后抓起姐姐的画笔不放。爷爷奶奶的视频祝福也一起存好了。',
          images: [IMG.birthday, IMG.family], media: 46, link: 'https://pan.baidu.com/s/1JxGrowth07FvDemo'
        },
        {
          id: 'n3', date: isoOffset(-108), tag: '旅行', title: '第一次看见海',
          text: '被浪花碰到脚的时候愣了三秒，然后笑得停不下来。在大理的三天，睡得比在家里还香。',
          images: [IMG.beach], media: 18, link: 'https://pan.baidu.com/s/1JxGrowth08FvDemo'
        },
        {
          id: 'n4', date: isoOffset(-189), tag: '语言', title: '会清楚地叫“姐姐”了',
          text: '之前只会含含糊糊地喊，这天早上看见小满起床，突然清清楚楚叫了一声“姐姐”。小满答应得格外响亮。',
          images: [IMG.family], media: 3, link: 'https://pan.baidu.com/s/1JxGrowth09FvDemo'
        }
      ]
    }
  };

  /* ---------- 记事本 ---------- */
  /* 纯文本 + ☐ 待办。important 的会进首页「重要提醒」，remind 为日期时间串。 */
  const notes = [
    {
      id: 'n01',
      title: '小满的疫苗本复印件要交',
      body: '幼儿园下周一收，班主任李老师。\n☐ 复印疫苗本首页\n☐ 复印接种记录页\n☑ 已和李老师确认截止时间',
      tags: ['孩子', '待办'],
      important: true,
      pinned: true,
      remind: isoOffset(1) + 'T09:00',
      updated: isoOffset(0)
    },
    {
      id: 'n02',
      title: '房贷 12 月还款日',
      body: '20 号之前存够，卡里现在还差 2000，周五转进去。\n· 顺便看下利率有没有调整',
      tags: ['财务'],
      important: true,
      pinned: false,
      remind: isoOffset(11) + 'T20:00',
      updated: isoOffset(-1)
    },
    {
      id: 'n03',
      title: '父亲下次复查时间',
      body: '心内科李主任，周二上午门诊，提前一天在公众号挂号。带上上次的心电图和血压记录。',
      tags: ['家人', '医疗'],
      important: false,
      pinned: false,
      remind: isoOffset(6) + 'T08:30',
      updated: isoOffset(-3)
    },
    {
      id: 'n04',
      title: '资料库要补的东西',
      body: '☐ 小满的疫苗本扫描件\n☐ 房产证第二页\n☐ 车的年检标\n☑ 身份证正反面（已加密）',
      tags: ['整理'],
      important: false,
      pinned: true,
      remind: null,
      updated: isoOffset(-4)
    },
    {
      id: 'n05',
      title: '周末想做的事',
      body: '天气好就带小满和安安去湿地公园，带上野餐垫和风筝。',
      tags: ['生活'],
      important: false,
      pinned: false,
      remind: null,
      updated: isoOffset(-6)
    }
  ];

  /* ---------- 家庭设备 ---------- */
  /* 说明：这些厂商没有统一开放接口。camera / ac 可局域网直连，其余需要网关中转。 */
  const devices = [
    {
      id: 'd01', name: '门口摄像头', brand: 'TP-Link', room: '玄关', group: '安防',
      icon: 'camera', color: '#3E6E58', soft: '#E6EFE8',
      online: true, status: '在线 · 今日 12 次移动侦测', meta: 'Tapo C200 · 局域网直连',
      action: 'view', actionLabel: '看画面', note: ''
    },
    {
      id: 'd02', name: '客厅主灯', brand: 'Yeelight', room: '客厅', group: '照明',
      icon: 'bulb', color: '#A4853F', soft: '#F4EDDB',
      online: true, status: '已开 · 亮度 60% · 4000K 中性光', meta: 'Yeelight 吸顶灯 · 局域网控制已开',
      action: 'toggle', actionLabel: '关灯', note: ''
    },
    {
      id: 'd03', name: '餐厅吊灯', brand: '米家', room: '餐厅', group: '照明',
      icon: 'lamp', color: '#93773D', soft: '#F4EDDB',
      online: true, status: '已关 · 上次 20:15 熄灯', meta: '米家 LED 吊灯 · 需设备 token',
      action: 'toggle', actionLabel: '开灯', note: ''
    },
    {
      id: 'd04', name: '主卧吸顶灯', brand: '米家', room: '主卧', group: '照明',
      icon: 'bulb', color: '#7C6A58', soft: '#EFE9E1',
      online: true, status: '已关 · 场景「晚安」待触发', meta: '米家吸顶灯 · 蓝牙 Mesh 需网关',
      action: 'toggle', actionLabel: '开灯', note: ''
    },
    {
      id: 'd05', name: '书房台灯', brand: 'Yeelight', room: '书房', group: '照明',
      icon: 'lamp', color: '#A96547', soft: '#F5E6DB',
      online: true, status: '已开 · 亮度 35% · 2700K 暖光', meta: 'Yeelight 台灯 · 局域网控制已开',
      action: 'toggle', actionLabel: '关灯', note: ''
    },
    {
      id: 'd06', name: '主卧空调', brand: '美的', room: '主卧', group: '环境',
      icon: 'wind', color: '#557794', soft: '#E8EFF5',
      online: true, status: '制冷 26°C · 风速自动', meta: '美居 · 局域网 UDP 直连',
      action: 'toggle', actionLabel: '关机', note: ''
    },
    {
      id: 'd07', name: '阳台晾衣架', brand: '好太太', room: '阳台', group: '生活',
      icon: 'hanger', color: '#A4853F', soft: '#F4EDDB',
      online: false, status: '未接入 · 需要网关', meta: '型号需支持米家才可接入',
      action: 'blocked', actionLabel: '待接入', note: '好太太大部分型号走自家 App，没有开放接口。若型号支持米家，可通过 Home Assistant 的米家集成接入。'
    },
    {
      id: 'd08', name: '客厅电视', brand: 'TCL', room: '客厅', group: '影音',
      icon: 'tv', color: '#5A6873', soft: '#EAEEF0',
      online: true, status: '待机 · 可遥控', meta: 'Android TV · ADB 4683 端口',
      action: 'toggle', actionLabel: '开机', note: ''
    }
  ];

  const recentSearches = ['疫苗', '小满 幼儿园', '护照', '保险合同'];

  window.FV_DATA = {
    currentUser: { name: '林序', role: '家庭管理员', initial: '序', color: '#36624F', soft: '#DCE9DF' },
    family: { name: '小满一家', members: 5 },
    members: members,
    categories: categories,
    assets: assets,
    growth: growth,
    notes: notes,
    devices: devices,
    recentSearches: recentSearches,
    images: IMG,
    storage: { usedMb: 312, totalMb: 1024, encryptedCount: 8 },
    todayISO: isoOffset(0)
  };
})();
