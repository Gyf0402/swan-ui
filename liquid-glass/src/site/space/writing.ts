import type { Locale } from '../i18n'

const words = {
  title: ["作品名称","Title","작품명","作品名","Başlık"],
  about: ["设计介绍","Description","작품 소개","説明","Açıklama"],
  name: ["例：水波纹开关","e.g. Ripple switch","예시: 물결 스위치","例：波紋スイッチ","Ör. Dalga düğmesi"],
  intro: ["它用在什么场景？交互上有哪些特别之处？","Where does this fit? What makes the interaction special?","어디에 사용하나요? 어떤 인터랙션이 특별한가요?","使用シーンと操作の特徴を書きましょう。","Nerede kullanılır? Etkileşimi nasıl tasarladın?"],
  kind: ["资源类型","Resource type","유형","種類","Kaynak türü"],
  category: ["组件分类","Category","카테고리","カテゴリー","Kategori"],
  tags: ["标签","Tags","태그","タグ","Etiketler"],
  tagHint: ["用空格或逗号分隔，最多 6 个","Up to 6, use spaces or commas","공백 또는 쉼표로 최대 6개","空白またはカンマで6個まで","Boşluk veya virgülle en çok 6"],
  original: ["我独立创作的设计","My own creation","직접 만든 작품","自分で制作した作品","Kendi tasarımım"],
  remix: ["在他人作品上改造","An adaptation with credit","기존 작품 리믹스","既存の作品をアレンジ","Kaynaklı uyarlama"],
  find: ["推荐外部优秀设计","Recommend a design","외부 디자인 추천","他の作品を推薦","Tasarım öner"],
  origin: ["创作方式","Authorship","창작 방식","制作方法","Eser türü"],
  profile: ["公开展示的名字","A public alias","공개 닉네임","公開用の名前","Görünen takma ad"],
  byline: ["署名会展示在社区，同一账号的作品会集中显示。","Your credit and other published works will be visible together.","공개 이름과 같은 계정의 작품이 함께 표시됩니다.","公開名と同じアカウントの作品がまとめて表示されます。","İsminiz ve bu hesaptaki diğer eserler birlikte gösterilir."],
  format: ["展示方式","Show as","표시 방식","表示方法","Sunum"],
  html: ["在线预览","Live HTML","HTML 미리보기","HTMLプレビュー","Canlı HTML"],
  code: ["源码与封面","Code & cover","코드와 표지","コードと表紙","Kod ve kapak"],
  link: ["站外链接","Link","외부 링크","外部リンク","Dış bağlantı"],
  linkHelp: ["保留原站入口。请使用你有权展示的封面，勿上传第三方付费源码。","Link to the original. Use an authorized cover and keep paid material private.","출처 링크와 허가받은 표지만 공유하세요.","元サイトへのリンクと掲載可能な表紙のみご利用ください。","Kaynak bağlantısını ve izinli bir kapak kullan."],
  htmlHelp: ["粘贴 HTML、内联 SVG 和 CSS。需要脚本或 React 时，请导入文件或选「源码与封面」。","Paste HTML, inline SVG and CSS. For scripts or React, import files or choose Code & cover.","HTML, SVG, CSS를 붙여넣으세요. 스크립트나 React는 파일을 가져오거나 코드와 표지를 선택하세요.","HTML、SVG、CSS を貼り付けます。スクリプトや React はファイルを読み込むか「コードと表紙」を選択。","HTML, SVG ve CSS yapıştır. Betikler veya React için dosya yükle veya Kod ve kapak seç."],
  sample: ["试用示例","Insert example","예시 사용","例を挿入","Örnek ekle"],
  upload: ["上传封面","Upload cover","표지 업로드","表紙を選択","Kapak yükle"],
  changeCover: ["替换封面","Replace cover","표지 변경","表紙を変更","Kapağı değiştir"],
  imageHelp: ["拖入 PNG、JPG 或 WebP，最大 8 MB。已按 16∶10 完整适配。","Drop PNG, JPG or WebP up to 8 MB. Fit to 16∶10.","PNG, JPG, WebP 최대 8MB. 16∶10으로 맞춥니다.","PNG、JPG、WebP、8MBまで。16∶10に調整。","8 MB’a kadar PNG, JPG veya WebP. 16∶10 boyutuna sığar."],
  badImage: ["图片无法读取或超过 8 MB","Unsupported image or over 8 MB","지원하지 않는 파일 또는 8MB 초과","未対応の画像、または8MB超","Desteklenmeyen veya 8 MB üstü resim"],
  samplePreview: ["输入代码后在这里查看效果","Enter code to see the result here","코드를 입력하면 미리보기가 표시됩니다","コードを入力すると表示されます","Önizleme için kod gir"],
  failed: ["无法预览，请检查 HTML 和 CSS 或切换为源码与封面。","Check HTML and CSS, or choose Code & cover.","코드를 확인하거나 코드와 표지를 선택하세요.","コードを確認するか、コードと表紙を選択してください。","Kodu kontrol et veya Kod ve kapak seç."],
  external: ["原作链接","Original URL","원본 링크","元作品のリンク","Kaynak bağlantısı"],
  optional: ["选填","Optional","선택","任意","İsteğe bağlı"],
  ai: ["允许天鹅 UI 的 AI 接入检索并读取本作品","Include this work and its source in Swan UI’s AI catalog","AI 카탈로그에서 작품과 코드 공유","AIカタログに作品とコードを掲載","Eseri ve kodu AI kataloğuna ekle"],
  rights: ["我确认有权发布这些内容和封面，已按要求署名并遵守原作许可。","I have the right to publish this work and cover, and have met credit and license requirements.","저작물과 표지 게시 권한 및 출처 표기를 확인했습니다.","掲載権限があり、原作の表示と利用条件を守っています。","Yayın hakkım olduğunu, atıf ve lisans koşullarına uyduğumu doğrularım."],
  notice: ["公开后访客可查看内容和你提交的源码，请勿包含密钥、隐私或未获授权的素材。","Content and source are public after approval. Remove keys, personal data and unlicensed assets.","승인 후 코드가 공개됩니다. 키와 개인정보를 삭제하세요.","承認後はコードも公開されます。秘密情報を含めないでください。","Onaydan sonra kod herkese açık. Anahtar ve kişisel veri ekleme."],
  submit: ["提交审核","Submit for review","심사 요청","審査に提出","İncelemeye gönder"],
  save: ["保存草稿","Save draft","초안 저장","下書き保存","Taslağı kaydet"],
  discard: ["放弃尚未保存的修改？","Discard unsaved changes?","저장하지 않은 변경 사항을 버릴까요?","未保存の変更を破棄しますか？","Kaydetmeden çıkılsın mı?"],
  keepEditing: ["继续编辑","Keep editing","계속 편집","編集を続ける","Düzenlemeye devam et"],
  leave: ["放弃修改","Discard changes","변경사항 삭제","変更を破棄","Değişiklikleri sil"],
  required: ["请填写必填项、检查预览并确认发布权。","Check required fields, preview and publishing rights.","필수 항목과 게시 권한을 확인하세요.","必須項目と掲載権限を確認してください。","Zorunlu alanlar ve hakları kontrol et."],
  draft: ["未命名作品","Untitled work","제목 없음","無題の作品","İsimsiz eser"],
  blocked: ["该稿件正在审核，如需修改请先撤回。","Withdraw this submission to edit it.","수정하려면 신청을 철회하세요.","編集するには申請を取り消してください。","Düzenlemek için gönderiyi geri çek."],
  saveConflict: ["草稿保存冲突","Draft conflict","초안 저장 충돌","下書きの保存が競合しました","Taslak kaydetme çakışması"],
  conflictHelp: ["其他窗口可能已更新这份稿件。自动保存已暂停，本页修改仍在。可另存为新草稿，或重新加载最新版本。","Another window may have updated this work. Autosave is off. Your edits are still here. Save a copy or load the latest version.","다른 창에서 작품을 수정했을 수 있습니다. 자동 저장을 중지했고 이 창의 편집 내용은 유지됩니다. 사본을 저장하거나 최신 버전을 불러오세요.","別のウィンドウで更新された可能性があります。自動保存を停止し、この画面の変更を保持しています。別の下書きとして保存するか、最新版を読み込んでください。","Eser başka bir pencerede güncellenmiş olabilir. Otomatik kayıt durdu. Değişikliklerin burada duruyor. Bir kopya kaydet veya son sürümü yükle."],
  copyDraft: ["另存为新草稿","Save a copy","새 초안으로 저장","別の下書きとして保存","Kopyasını kaydet"],
  copyCover: ["另存时不会复制服务器上的旧封面。","The copy won’t include the previous cover stored on the server.","서버에 저장된 기존 표지는 복사되지 않습니다.","サーバー上の元のカバーはコピーされません。","Sunucudaki önceki kapak kopyaya eklenmez."],
  reload: ["重新加载","Reload latest","최신 버전 불러오기","最新版を読み込む","Son sürümü yükle"],
  replaceLocal: ["放弃本页修改并重新加载","Discard edits and reload","수정 사항을 버리고 다시 불러오기","変更を破棄して再読み込み","Değişiklikleri sil ve yeniden yükle"],
  failedCopy: ["另存失败。请检查内容和草稿空间，或导出项目。","Copy failed. Check the contents and draft quota, or export your project.","사본을 저장하지 못했습니다. 내용과 초안 용량을 확인하거나 프로젝트를 내보내세요.","コピーできません。内容と下書きの空き容量を確認するか、書き出してください。","Kopya kaydedilemedi. İçeriği ve taslak kotasını kontrol et veya projeyi dışa aktar."],
  conflict: ["稿件已有更新。重新打开后可恢复本页草稿，核对后再保存。","The work was updated. Reopen, restore this tab's draft, then review and save.","작품이 업데이트되었습니다. 다시 연 뒤 이 탭의 초안을 복원하고 확인 후 저장하세요.","作品が更新されました。開き直すとこのタブの下書きを復元できるので、確認してから保存してください。","Eser güncellendi. Yeniden açıp bu sekmenin taslağını geri yükleyin ve kontrol ettikten sonra kaydedin."],
  remixAction: ["基于此作品二创","Remix this work","리믹스하기","アレンジを作る","Bu eseri uyarla"],
  public: ["查看公开页","Public page","공개 페이지","公開ページ","Herkese açık sayfa"],
  sent: ["已提交审核","Submitted for review","제출됨","審査に提出済み","İncelemeye gönderildi"],
  stored: ["草稿已保存","Draft saved","초안 저장됨","下書き保存済み","Taslak kaydedildi"],
}
const tables=new Map<Locale,Record<keyof typeof words,string>>()
export function writing(locale:Locale) {
  const cached=tables.get(locale)
  if(cached)return cached
  const i={zh:0,en:1,ko:2,ja:3,tr:4}[locale]
  const table=Object.fromEntries(Object.entries(words).map(([k,row])=>[k,row[i]])) as Record<keyof typeof words,string>
  tables.set(locale,table)
  return table
}
