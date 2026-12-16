import type { Locale } from '../i18n'

const terms = {
  title:['生成样式建议','Suggest styles','스타일 제안','スタイルを提案','Stil öner'],
  mode:['本地模拟','Local simulation','로컬 시뮬레이션','ローカルシミュレーション','Yerel simülasyon'],
  hint:['从所选组件提取颜色和圆角，生成一个 CSS 文件。每次任务消耗 1 次模拟额度。','Use the selected component’s colors and corners to suggest a CSS file. Each task uses one mock credit.','선택한 컴포넌트의 색상과 모서리로 CSS 파일을 제안합니다. 작업당 모의 크레딧 1개를 사용합니다.','選択したコンポーネントの色と角丸を基に CSS ファイルを提案します。1 回につき模擬枠を 1 件使います。','Seçilen bileşenin renklerinden ve köşelerinden bir CSS dosyası önerilir. Her işlem bir deneme hakkı kullanır.'],
  saveFirst:['请先以源码模式保存当前草稿。','Save the current draft in code mode first.','먼저 코드 모드에서 초안을 저장하세요.','まずソースコード形式で下書きを保存してください。','Önce taslağı kod modunda kaydet.'],
  used:['今日已用','Used today','오늘 사용량','本日の使用数','Bugün kullanılan'],
  source:['参考组件','Reference component','참조 컴포넌트','参照コンポーネント','Referans bileşen'],
  choose:['选择已授权组件','Choose an authorized component','허가된 컴포넌트 선택','許可されたコンポーネントを選択','İzinli bir bileşen seç'],
  goal:['改动目标','Change','변경할 항목','変更内容','Değişiklik'],
  controls:['表单控件样式','Style form controls','폼 컨트롤 스타일','フォームのスタイル','Form alanlarına stil ver'],
  focus:['键盘焦点轮廓','Highlight keyboard focus','키보드 포커스 표시','キーボードのフォーカス枠','Klavye odağını vurgula'],
  start:['生成建议','Generate suggestion','제안 생성','提案を生成','Öneri oluştur'],
  queued:['正在排队','Queued','대기 중','順番待ち','Sırada'],
  generating:['正在生成样式','Generating styles','스타일 생성 중','スタイルを生成中','Stiller oluşturuluyor'],
  compiling:['正在隔离编译','Compiling in isolation','격리된 환경에서 컴파일 중','隔離環境でコンパイル中','Yalıtılmış ortamda derleniyor'],
  ready:['隔离编译通过，未运行代码','Compiled in isolation. No code was run.','격리 컴파일 완료. 코드를 실행하지 않았습니다.','隔離環境でコンパイル済み。コードは未実行です。','Yalıtılmış derleme başarılı. Kod çalıştırılmadı.'],
  deps:['编译依赖','Build dependencies','빌드 의존성','ビルド依存関係','Derleme bağımlılıkları'],
  none:['无','None','없음','なし','Yok'],
  added:['新增文件','New file','새 파일','新規ファイル','Yeni dosya'],
  reject:['放弃建议','Discard','제안 버리기','提案を破棄','Öneriyi at'],
  confirm:['确认并保存新草稿','Confirm and save new draft','확인 후 새 초안 저장','確認して新しい下書きを保存','Onayla ve yeni taslağı kaydet'],
  applied:['已保存新草稿','New draft saved','새 초안을 저장했습니다','新しい下書きを保存しました','Yeni taslak kaydedildi'],
  expired:['建议已过期，请重新生成。','Suggestion expired. Generate a new one.','제안이 만료되었습니다. 다시 생성하세요.','提案の期限が切れました。再生成してください。','Önerinin süresi doldu. Yeniden oluştur.'],
  expires:['确认截止','Review by','확인 기한','確認期限','Son onay saati'],
  rejected:['建议已放弃，原稿未改动。','Discarded. The draft is unchanged.','제안을 버렸습니다. 초안은 그대로입니다.','提案を破棄しました。下書きは変更されていません。','Öneri atıldı. Taslak değişmedi.'],
  cancelled:['生成已取消，原稿未改动。','Cancelled. The draft is unchanged.','생성을 취소했습니다. 초안은 그대로입니다.','生成を取り消しました。下書きは変更されていません。','İşlem iptal edildi. Taslak değişmedi.'],
  quota:['今日模拟额度已用完。','No mock credits left today.','오늘의 모의 크레딧을 모두 사용했습니다.','本日の模擬枠を使い切りました。','Bugünkü deneme hakların bitti.'],
  denied:['材料授权已失效，请重新选择。','Access changed. Choose another component.','권한이 변경되었습니다. 다른 컴포넌트를 선택하세요.','利用権限が変わりました。選び直してください。','Erişim değişti. Başka bir bileşen seç.'],
  changed:['草稿或来源已更新，请刷新后重试。','The draft or source changed. Refresh and try again.','초안 또는 출처가 변경되었습니다. 새로 고친 후 다시 시도하세요.','下書きまたは参照元が変わりました。再読み込みしてください。','Taslak veya kaynak değişti. Yenileyip tekrar dene.'],
  timeout:['生成超时，原稿未改动。','Task timed out. The draft is unchanged.','시간이 초과되었습니다. 초안은 그대로입니다.','生成がタイムアウトしました。下書きは変更されていません。','Süre doldu. Taslak değişmedi.'],
  compile:['编译未通过，请检查项目源码。','Compilation failed. Check the project files.','컴파일에 실패했습니다. 프로젝트 파일을 확인하세요.','コンパイルに失敗しました。ソースを確認してください。','Derleme başarısız. Proje dosyalarını kontrol et.'],
  project:['项目过大或文件数已达上限。','Project or file count exceeds the limit.','프로젝트 크기 또는 파일 개수 한도를 초과했습니다.','プロジェクトの容量またはファイル数が上限を超えています。','Proje boyutu veya dosya sayısı sınırı aşıldı.'],
  busy:['编译繁忙，请稍后重试。','Compiler busy. Try again shortly.','컴파일러 사용 중입니다. 잠시 후 다시 시도하세요.','コンパイラが混雑しています。後でお試しください。','Derleyici meşgul. Biraz sonra tekrar dene.'],
  unavailable:['连接中断，请重试。','Connection interrupted. Try again.','연결이 끊겼습니다. 다시 시도하세요.','接続が切れました。再試行してください。','Bağlantı kesildi. Tekrar dene.'],
} satisfies Record<string,[string,string,string,string,string]>

export function generationWords(locale:Locale) {
  const index = {zh:0,en:1,ko:2,ja:3,tr:4}[locale]
  return Object.fromEntries(Object.entries(terms).map(([key,values]) => [key,values[index]])) as Record<keyof typeof terms,string>
}
