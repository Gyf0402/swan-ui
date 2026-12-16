import { LOCALES, type Locale } from '../i18n.ts'
const labels={
  quick:['复制提示词','Copy prompt','프롬프트 복사','プロンプトをコピー','İstemi kopyala'],
  saveLibrary:['存入本机 AI 库','Save to local AI library','로컬 AI 라이브러리에 저장','ローカル AI ライブラリに保存','Yerel AI kütüphanesine kaydet'],
  savedLibrary:['已存入本机 AI 库，仅保存在此浏览器','Saved to the local AI library on this browser only','이 브라우저의 로컬 AI 라이브러리에 저장했습니다','このブラウザーのローカル AI ライブラリに保存しました','Bu tarayıcıdaki yerel AI kütüphanesine kaydedildi'],
  saveFailed:['未能存入本机 AI 库，请检查浏览器存储','Could not save. Check browser storage.','저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.','保存できませんでした。ブラウザーの保存領域を確認してください。','Kaydedilemedi. Tarayıcı depolamasını denetleyin.'],
  choose:['选择文件','Choose a file','파일 선택','ファイルを選択','Dosya seç'],
  files:['文件','Files','파일','ファイル','Dosyalar'],
  download:['下载文件','Download file','파일 다운로드','ファイルを保存','Dosya indir'],
  image:['复制预览图','Copy preview','미리보기 복사','プレビュー画像をコピー','Önizlemeyi kopyala'],
  saveImage:['保存预览图','Save preview','미리보기 저장','画像を保存','Önizlemeyi kaydet'],
  noImage:['无法读取预览图，请稍后再试。','Preview unavailable. Try again later.','미리보기를 읽을 수 없어요. 잠시 후 다시 시도해 주세요.','画像の取得に失敗しました。後ほど再度お試しください。','Önizleme alınamadı. Daha sonra tekrar deneyin.'],
  installer:['复制安装命令','Copy install command','설치 명령어 복사','インストールコマンドをコピー','Kurulum komutunu kopyala'],
  cli:['复制下载命令','Copy download command','다운로드 명령어 복사','ダウンロードコマンドをコピー','İndirme komutunu kopyala'],
  setup:['接入指南','Setup guide','연결 가이드','接続ガイド','Kurulum'],
  blocked:['此资源未开放 AI 访问或已下架。','AI access is off or the resource is no longer listed.','AI 접근이 허용되지 않거나 게시가 중단되었어요.','AI への公開が停止中か、掲載が終了しました。','Yapay zekâ erişimi kapalı veya kaynak kaldırıldı.'],
  fail:['暂时无法读取资源。','Unable to read this resource.','지금은 자료를 열 수 없어요.','資料を取得できませんでした。','Kaynak okunamadı.'],
  retry:['重试','Retry','다시 시도','再試行','Tekrar dene'],
  copy:['复制文件内容','Copy file contents','파일 내용 복사','内容をコピー','Dosya içeriğini kopyala'],
  pending:['正在读取…','Loading…','불러오는 중…','読み込み中…','Yükleniyor…'],
  copyFor:['复制专用提示词','Copy a tailored prompt','맞춤 프롬프트 복사','ツール別の指示をコピー','Özel istemi kopyala'],
  noSend:['只复制到本机，粘贴后再发送。','Copied locally. Paste when ready.','기기에만 복사돼요. 붙여넣어 보내세요.','端末へコピーし、貼り付けて送信します。','Yalnızca cihazına kopyalanır. Göndermek için yapıştır.'],
  noSource:['仅有说明，未提供源码。','Description only. No source files.','설명만 있고 소스는 없어요.','説明のみで、ソースはありません。','Yalnızca açıklama var. Kaynak dosya yok.'],
  manual:['浏览器未允许自动复制。请选中文本手动复制。','Clipboard access is blocked. Select and copy the text.','클립보드 권한이 없어요. 텍스트를 선택하여 복사해 주세요.','自動コピーが許可されていません。選択してコピーしてください。','Pano erişimi engellendi. Metni seçip kopyalayın.'],
  back:['返回','Back','뒤로','戻る','Geri'],
  all:['全选','Select all','모두 선택','すべて選択','Tümünü seç'],
  close:['关闭','Close','닫기','閉じる','Kapat'],
  open:['打开','Open','열기','開く','Aç'],
  local:['本机内容需手动附上可共享的文件。','Attach permitted local files manually.','공유할 수 있는 로컬 파일을 직접 첨부하세요.','共有できるローカルファイルを手動で添付してください。','Paylaşılabilir yerel dosyaları elle ekleyin.'],
} as const
type Copy={ [K in keyof typeof labels]:string }
const texts=Object.fromEntries(LOCALES.map((l,i)=>[l,Object.fromEntries(Object.entries(labels).map(([key,item])=>[key,item[i]]))])) as Record<Locale,Copy>
export const words=(locale:Locale)=>texts[locale]
