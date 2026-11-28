import {loadData} from './data.js';
const target=document.getElementById('release-sources');
try {
  const {master}=await loadData();
  document.getElementById('release-description').textContent=`${master.seasonName} · データ版 ${master.dataVersion}。通常スーパーリーグ上位150掲載件の推奨技を使用します。`;
  for(const source of master.sources) {
    const item=document.createElement('li'), link=document.createElement('a');
    link.href=source.url; link.textContent=source.path || '日本語技名の独立対応表';
    item.append(link,document.createTextNode(` · 版 ${source.revision} · ${source.retrievedAt ? '取得 '+source.retrievedAt : '確認 '+source.checkedAt}`));
    target.append(item);
  }
} catch { document.getElementById('release-description').textContent='データの検証に失敗しました。再読み込みしてください。'; }
