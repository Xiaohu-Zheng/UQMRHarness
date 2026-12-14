/**
 * The UQMRLab algorithm taxonomy — the shared single source.
 *
 * Read from the private `Xiaohu-Zheng/UQMRLab` repository: `uqmrlib/` holds five
 * top-level packages with twenty-nine sub-packages between them. A paper is
 * archived by naming one of these paths, so the analysis must answer in this
 * vocabulary rather than in free text.
 *
 * The paper-watch archive analysis and the paper-management library both
 * consume this module; the list lives nowhere else.
 *
 * The keyword lists are not the whole judgement — the model reads the paper's
 * title and abstract. They exist so the same taxonomy can also answer offline,
 * and so the prompt can show the model what each path covers.
 */

/** Top-level directions, in the order the library documents them. */
export const DIRECTIONS = [
  {
    id: 'data_tools',
    zh: '数据处理与分析',
    en: 'Data processing and analysis',
    summary: '数据预处理、可视化、相关性/耦合分析、数据融合、传感器布置',
  },
  {
    id: 'multiscale_modeling',
    zh: '多尺度建模',
    en: 'Multiscale modeling',
    summary: '基础模型、集成建模、模型修正、物理场建模、代理模型、时间序列、训练评估',
  },
  {
    id: 'multiscale_reliability',
    zh: '多尺度可靠性',
    en: 'Multiscale reliability',
    summary: '异常检测、贝叶斯网络可靠性、故障诊断、可靠性分析、剩余寿命预测',
  },
  {
    id: 'uncertainty_analysis',
    zh: '不确定性分析',
    en: 'Uncertainty analysis',
    summary: '深度学习不确定性、证据理论、多项式混沌、概率输入、敏感性分析、校准、传播',
  },
  {
    id: 'uncertainty_design',
    zh: '不确定性设计',
    en: 'Uncertainty-based design',
    summary: '无导数优化、生成式设计、可靠性优化设计、代理模型优化、多学科优化架构',
  },
]

/**
 * The archiveable sub-categories, each a path the library really contains.
 *
 * `covers` is the model-facing description; `keywords` powers the offline path.
 */
export const CATEGORIES = [
  // --- data_tools ---
  {
    path: 'data_tools/data_analysis',
    zh: '数据分析',
    en: 'Data analysis',
    covers: '统计描述、分布拟合、自/互相关、平稳性、变点检测、特征提取、信息论指标、Copula',
    keywords: ['data analysis', 'statistical analysis', 'distribution fitting', 'autocorrelation',
      'cross-correlation', 'stationarity', 'change point', 'feature extraction', 'entropy',
      'mutual information', 'copula'],
  },
  {
    path: 'data_tools/data_fusion',
    zh: '数据融合',
    en: 'Data fusion',
    covers: '多源数据融合、多传感器信息融合、异构数据对齐与合并',
    keywords: ['data fusion', 'sensor fusion', 'multi-source', 'multisource', 'information fusion',
      'heterogeneous data', 'multi-modal fusion'],
  },
  {
    path: 'data_tools/data_processing',
    zh: '数据预处理',
    en: 'Data preprocessing',
    covers: '缺失值、去噪、滤波、归一化、重采样、异常值、数据增强',
    keywords: ['data preprocessing', 'missing value', 'imputation', 'denoising', 'filtering',
      'normalization', 'resampling', 'outlier', 'data augmentation', 'signal processing'],
  },
  {
    path: 'data_tools/data_visualization',
    zh: '数据可视化',
    en: 'Data visualization',
    covers: '可视化方法、交互式图表、降维投影展示',
    keywords: ['data visualization', 'visual analytics', 'visualisation', 't-sne', 'umap',
      'dimension reduction', 'interactive plot'],
  },
  {
    path: 'data_tools/sensor_placement',
    zh: '传感器布置',
    en: 'Sensor placement',
    covers: '传感器优化布置、可观性、信息增益导向的测点选择',
    keywords: ['sensor placement', 'sensor placement optimization', 'optimal sensor',
      'measurement location', 'observability', 'sensor selection'],
  },

  // --- multiscale_modeling ---
  {
    path: 'multiscale_modeling/base_models',
    zh: '基础模型',
    en: 'Base models',
    covers: '神经网络、树模型、核方法等基学习器',
    keywords: ['base model', 'neural network', 'random forest', 'gradient boosting', 'kernel method',
      'support vector', 'base learner'],
  },
  {
    path: 'multiscale_modeling/ensemble_modeling',
    zh: '集成建模',
    en: 'Ensemble modeling',
    covers: '集成学习、Bagging/Boosting/Stacking、模型平均',
    keywords: ['ensemble', 'bagging', 'boosting', 'stacking', 'model averaging', 'mixture of experts'],
  },
  {
    path: 'multiscale_modeling/model_updating',
    zh: '模型修正',
    en: 'Model updating',
    covers: '有限元模型修正、参数识别、贝叶斯模型更新',
    keywords: ['model updating', 'model calibration', 'finite element model updating',
      'parameter identification', 'system identification', 'bayesian updating'],
  },
  {
    path: 'multiscale_modeling/physical_field_modeling',
    zh: '物理场建模',
    en: 'Physical field modeling',
    covers: 'PDE 求解、物理信息神经网络、场重建',
    keywords: ['physics-informed', 'pinn', 'partial differential equation', 'pde', 'physical field',
      'field reconstruction', 'finite element', 'operator learning', 'neural operator'],
  },
  {
    path: 'multiscale_modeling/surrogate_modeling',
    zh: '代理模型',
    en: 'Surrogate modeling',
    covers: '代理模型、响应面、Kriging/高斯过程、多保真度建模',
    keywords: ['surrogate model', 'surrogate modeling', 'response surface', 'kriging', 'gaussian process',
      'metamodel', 'multi-fidelity', 'multifidelity', 'emulator'],
  },
  {
    path: 'multiscale_modeling/time_series_forecasting',
    zh: '时间序列预测',
    en: 'Time series forecasting',
    covers: '时序预测、状态预测、序列建模',
    keywords: ['time series', 'forecasting', 'sequence prediction', 'temporal modeling',
      'state prediction', 'recurrent'],
  },
  {
    path: 'multiscale_modeling/training_evaluation',
    zh: '训练与评估',
    en: 'Training and evaluation',
    covers: '训练策略、损失设计、评估指标与benchmark',
    keywords: ['training strategy', 'loss function', 'evaluation metric', 'benchmark',
      'model evaluation', 'cross-validation'],
  },

  // --- multiscale_reliability ---
  {
    path: 'multiscale_reliability/anomaly_detection',
    zh: '异常检测',
    en: 'Anomaly detection',
    covers: '异常/新颖性检测、缺陷识别、异常评分',
    keywords: ['anomaly detection', 'outlier detection', 'novelty detection', 'fault detection',
      'defect detection', 'anomaly score'],
  },
  {
    path: 'multiscale_reliability/bn_reliability_modeling',
    zh: '贝叶斯网络可靠性建模',
    en: 'Bayesian-network reliability modeling',
    covers: '贝叶斯网络建模与可靠性推断、多态系统、压缩推断',
    keywords: ['bayesian network', 'belief network', 'multistate system', 'multi-state system',
      'compression inference', 'reliability inference', 'dag'],
  },
  {
    path: 'multiscale_reliability/fault_diagnosis',
    zh: '故障诊断',
    en: 'Fault diagnosis',
    covers: '故障分类、根因定位、诊断推理',
    keywords: ['fault diagnosis', 'diagnosis', 'fault classification', 'root cause',
      'fault isolation', 'troubleshooting'],
  },
  {
    path: 'multiscale_reliability/reliability_analysis',
    zh: '可靠性分析',
    en: 'Reliability analysis',
    covers: '可靠度计算、失效概率、可靠性灵敏度、蒙特卡洛与子集模拟',
    keywords: ['reliability analysis', 'reliability assessment', 'failure probability',
      'probability of failure', 'reliability index', 'subset simulation', 'first order reliability',
      'monte carlo simulation', 'lifetime'],
  },
  {
    path: 'multiscale_reliability/rul_prediction',
    zh: '剩余寿命预测',
    en: 'Remaining useful life prediction',
    covers: 'RUL 预测、退化建模、健康状态预测',
    keywords: ['remaining useful life', 'rul', 'degradation', 'prognostics', 'health indicator',
      'fatigue life', 'life prediction'],
  },

  // --- uncertainty_analysis ---
  {
    path: 'uncertainty_analysis/deep_learning_uq',
    zh: '深度学习不确定性',
    en: 'Uncertainty in deep learning',
    covers: '认知/偶然不确定性、贝叶斯神经网络、MC Dropout、深度集成、保形预测',
    keywords: ['epistemic', 'aleatoric', 'bayesian neural network', 'monte carlo dropout',
      'deep ensemble', 'uncertainty estimation', 'predictive uncertainty', 'conformal prediction',
      'calibration error', 'confidence estimation', 'uncertainty quantification'],
  },
  {
    path: 'uncertainty_analysis/evidence_theory',
    zh: '证据理论',
    en: 'Evidence theory',
    covers: 'Dempster-Shafer、信任函数、证据融合',
    keywords: ['evidence theory', 'dempster-shafer', 'belief function', 'plausibility',
      'evidence fusion', 'imprecise probability'],
  },
  {
    path: 'uncertainty_analysis/polynomial_chaos',
    zh: '多项式混沌展开',
    en: 'Polynomial chaos expansion',
    covers: 'PCE、稀疏/自适应 PCE、任意 PCE、深度学习增强 PCE',
    keywords: ['polynomial chaos', 'pce', 'arbitrary polynomial chaos', 'sparse polynomial',
      'spectral expansion', 'wiener-askey', 'chaos expansion'],
  },
  {
    path: 'uncertainty_analysis/probabilistic_input',
    zh: '概率输入建模',
    en: 'Probabilistic input modeling',
    covers: '输入不确定性建模、随机变量/过程、概率盒、区间与模糊输入',
    keywords: ['input uncertainty', 'probabilistic input', 'random variable', 'stochastic process',
      'probability box', 'p-box', 'interval uncertainty', 'fuzzy', 'aleatory input'],
  },
  {
    path: 'uncertainty_analysis/sensitivity_analysis',
    zh: '敏感性分析',
    en: 'Sensitivity analysis',
    covers: 'Sobol 指数、全局敏感性、方差分解、Shapley 归因',
    keywords: ['sensitivity analysis', 'sobol', 'global sensitivity', 'variance-based',
      'shapley', 'feature importance', 'parameter importance'],
  },
  {
    path: 'uncertainty_analysis/uncertainty_calibration',
    zh: '不确定性校准',
    en: 'Uncertainty calibration',
    covers: '概率校准、温度缩放、后验校准',
    keywords: ['calibration', 'probability calibration', 'temperature scaling', 'recalibration',
      'calibrated', 'expected calibration error', 'ece'],
  },
  {
    path: 'uncertainty_analysis/uncertainty_propagation',
    zh: '不确定性传播',
    en: 'Uncertainty propagation',
    covers: '不确定性传播、误差传递、前向传播分析',
    keywords: ['uncertainty propagation', 'error propagation', 'forward propagation',
      'propagation of uncertainty', 'uncertainty transmission'],
  },

  // --- uncertainty_design ---
  {
    path: 'uncertainty_design/derivative_free_optimization',
    zh: '无导数优化',
    en: 'Derivative-free optimization',
    covers: '无梯度优化、进化算法、贝叶斯优化',
    keywords: ['derivative-free', 'gradient-free', 'evolutionary algorithm', 'genetic algorithm',
      'bayesian optimization', 'black-box optimization', 'particle swarm'],
  },
  {
    path: 'uncertainty_design/generative_design',
    zh: '生成式设计',
    en: 'Generative design',
    covers: '生成模型驱动的设计、VAE/GAN/扩散模型设计生成',
    keywords: ['generative design', 'generative model', 'variational autoencoder', 'gan',
      'diffusion model', 'design generation', 'inverse design'],
  },
  {
    path: 'uncertainty_design/rbdo',
    zh: '可靠性优化设计',
    en: 'Reliability-based design optimization',
    covers: 'RBDO、可靠度约束优化、鲁棒优化设计',
    keywords: ['reliability-based design', 'rbdo', 'reliability based design optimization',
      'robust design', 'robust optimization', 'chance constraint', 'design under uncertainty'],
  },
  {
    path: 'uncertainty_design/surrogate_based_optimization',
    zh: '代理模型优化',
    en: 'Surrogate-based optimization',
    covers: '代理模型驱动的优化、采集函数、主动学习',
    keywords: ['surrogate-based optimization', 'surrogate assisted', 'acquisition function',
      'active learning', 'efficient global optimization', 'sample selection'],
  },
  {
    path: 'uncertainty_design/umdo_architecture',
    zh: '多学科优化架构',
    en: 'Multidisciplinary design optimization architecture',
    covers: 'UMDO 架构、多学科耦合、分布式优化',
    keywords: ['multidisciplinary design optimization', 'umdo', 'mdo', 'multidisciplinary',
      'coupled system', 'distributed optimization', 'system decomposition'],
  },
]

/** Look up one category by its library path. */
export function findCategory(path) {
  return CATEGORIES.find((category) => category.path === path) ?? null
}

/** Resolve a direction id for a category path. */
export function directionOf(path) {
  const id = String(path ?? '').split('/')[0]
  return DIRECTIONS.find((direction) => direction.id === id) ?? null
}

/**
 * Render the taxonomy for a prompt.
 * @returns one line per category, with its path and what it covers.
 */
export function taxonomyForPrompt() {
  return DIRECTIONS.map((direction) => {
    const children = CATEGORIES.filter((category) => category.path.startsWith(`${direction.id}/`))
    const lines = children.map((category) => `  - ${category.path} (${category.zh}): ${category.covers}`)
    return [`- ${direction.id} (${direction.zh}): ${direction.summary}`, ...lines].join('\n')
  }).join('\n')
}
