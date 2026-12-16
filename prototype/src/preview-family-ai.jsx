// Demo data for compound AI / messaging primitives. Keep the registry's own
// context, controls and styling. These examples are local and have no model.
export function familyAi({React, exports:x, author, slug, has, withWidth, button}) {
  const question = 'Show my saved components'
  const answer = '3 components in your collection.'
  const prompt = 'Design a compact card'
  const code = 'export function Action() {\n  return <button>Save</button>\n}'
  const tasks = ['Loaded 2 files','Rendering preview']
  const suggestions = ['Find a button','Show saved items','Explore cards']
  const placeholder = 'Ask about this component…'
  if (author==='Alwurts') {
    if (slug==='chat-suggestions' && has('ChatSuggestions','ChatSuggestionsHeader','ChatSuggestionsTitle','ChatSuggestionsDescription','ChatSuggestionsContent','ChatSuggestion'))
      return withWidth(<x.ChatSuggestions>
        <x.ChatSuggestionsHeader>
          <x.ChatSuggestionsTitle>Explore components</x.ChatSuggestionsTitle>
          <x.ChatSuggestionsDescription>Try a suggestion</x.ChatSuggestionsDescription>
        </x.ChatSuggestionsHeader>
        <x.ChatSuggestionsContent>{suggestions.map(v=><x.ChatSuggestion key={v}>{v}</x.ChatSuggestion>)}</x.ChatSuggestionsContent>
      </x.ChatSuggestions>)
    if (slug==='chat-input' && has('ChatInput','ChatInputTextArea','ChatInputSubmit'))
      return withWidth(<x.ChatInput><x.ChatInputTextArea placeholder={placeholder}/><x.ChatInputSubmit aria-label="Send"/></x.ChatInput>)
  }
  if (author==='elements-') {
    if (slug==='ai-artifact' && has('AiArtifact','AiArtifactHeader','AiArtifactTitle','AiArtifactDescription','AiArtifactContent','AiArtifactCode'))
      return withWidth(<x.AiArtifact>
        <x.AiArtifactHeader>
          <x.AiArtifactTitle>Action.tsx</x.AiArtifactTitle>
          <x.AiArtifactDescription>React component</x.AiArtifactDescription>
        </x.AiArtifactHeader>
        <x.AiArtifactContent><x.AiArtifactCode language="tsx" code={code}/></x.AiArtifactContent>
      </x.AiArtifact>)
    if (slug==='chain-of-thought' && has('AiChainOfThought','AiChainOfThoughtHeader','AiChainOfThoughtContent','AiChainOfThoughtStep'))
      return withWidth(<x.AiChainOfThought defaultOpen>
        <x.AiChainOfThoughtHeader title="Import status" stepCount={2} completedCount={1}/>
        <x.AiChainOfThoughtContent>
          {tasks.map((title,i)=><x.AiChainOfThoughtStep key={title} status={i?'active':'complete'} title={title}/>)}
        </x.AiChainOfThoughtContent>
      </x.AiChainOfThought>)
    if (slug==='conversation-tree' && has('AiConversationTree','AiConversationTreeHeader','AiConversationTreeContent'))
      return withWidth(<x.AiConversationTree defaultExpandAll nodes={[{id:'q',type:'user',content:question,children:[{id:'a',type:'assistant',content:answer}]}]}>
        <x.AiConversationTreeHeader title="Collection"/><x.AiConversationTreeContent/>
      </x.AiConversationTree>)
    if (slug==='prompt-diff' && has('AiPromptDiff','AiPromptDiffHeader','AiPromptDiffViewToggle','AiPromptDiffContent'))
      return withWidth(<x.AiPromptDiff before="Design a card" after={prompt}>
        <x.AiPromptDiffHeader title="Edit prompt"><x.AiPromptDiffViewToggle/></x.AiPromptDiffHeader><x.AiPromptDiffContent/>
      </x.AiPromptDiff>)
    if (slug==='sources' && has('AiSources','AiSourcesTrigger','AiSourcesContent','AiSourcesList','AiSource')) {
      const sources = [{url:'https://react.dev/',title:'React',snippet:'React components'},{url:'https://vite.dev/',title:'Vite',snippet:'Build tools'}]
      return withWidth(<x.AiSources defaultOpen sources={sources}>
        <x.AiSourcesTrigger/>
        <x.AiSourcesContent><x.AiSourcesList>{sources.map(s=><x.AiSource source={s} key={s.title}/>)}</x.AiSourcesList></x.AiSourcesContent>
      </x.AiSources>)
    }
    if (slug==='stream-debugger' && has('AiStreamDebugger','AiStreamDebuggerHeader','AiStreamDebuggerContent')) {
      const chunks=[{id:'text',type:'text',content:answer,timestamp:new Date(0)},{id:'end',type:'finish',content:'Done',timestamp:new Date(800)}]
      return withWidth(<x.AiStreamDebugger chunks={chunks}>
        <x.AiStreamDebuggerHeader title="Stream"/><x.AiStreamDebuggerContent/>
      </x.AiStreamDebugger>)
    }
    if (slug==='tool-call' && has('AiToolCall','AiToolCallHeader','AiToolCallContent','AiToolCallInput','AiToolCallOutput'))
      return withWidth(<x.AiToolCall name="findComponents" state="completed" defaultOpen>
        <x.AiToolCallHeader/>
        <x.AiToolCallContent>
          <x.AiToolCallInput input={{category:'buttons'}}/>
          <x.AiToolCallOutput>3 components</x.AiToolCallOutput>
        </x.AiToolCallContent>
      </x.AiToolCall>)
  }
  if (author==='nexus-ui') {
    if (slug==='suggestions' && has('Suggestions','SuggestionList','Suggestion'))
      return withWidth(<x.Suggestions>
        <x.SuggestionList>{suggestions.map(q=><x.Suggestion key={q}>{q}</x.Suggestion>)}</x.SuggestionList>
      </x.Suggestions>)
    if (slug==='chain-of-thought' && has('ChainOfThought','ChainOfThoughtTrigger','ChainOfThoughtContent','ChainOfThoughtStep','ChainOfThoughtStepTitle'))
      return withWidth(<x.ChainOfThought defaultOpen>
        <x.ChainOfThoughtTrigger>Import status</x.ChainOfThoughtTrigger>
        <x.ChainOfThoughtContent>{tasks.map((v,i)=>
          <x.ChainOfThoughtStep status={i?'active':'completed'} key={v}>
            <x.ChainOfThoughtStepTitle label={v}/>
          </x.ChainOfThoughtStep>)}
        </x.ChainOfThoughtContent>
      </x.ChainOfThought>)
  }
  if (author==='iamtoribryan' && slug==='chat-composer' && has('LocalChatComposerProvider','ChatComposerFrame','ChatComposerInput','ChatComposerFooter','ChatComposerSubmit'))
    return withWidth(<x.LocalChatComposerProvider>
      <x.ChatComposerFrame>
        <x.ChatComposerInput placeholder={placeholder}/>
        <x.ChatComposerFooter><x.ChatComposerSubmit/></x.ChatComposerFooter>
      </x.ChatComposerFrame>
    </x.LocalChatComposerProvider>)
  if (author==='ibelick') {
    if (slug==='prompt-input' && has('PromptInput','PromptInputTextarea','PromptInputActions','PromptInputAction'))
      return withWidth(<x.PromptInput>
        <x.PromptInputTextarea placeholder={placeholder}/>
        <x.PromptInputActions><x.PromptInputAction tooltip="Send"><button type="button" className={button}>Send</button></x.PromptInputAction></x.PromptInputActions>
      </x.PromptInput>)
    if (slug==='code-block' && has('CodeBlock','CodeBlockCode'))
      return withWidth(<x.CodeBlock><x.CodeBlockCode code={code} language="tsx"/></x.CodeBlock>)
  }
  if (author==='russellbloxwich' && slug==='code-block' && has('Code','CodeHeader','CodeFilename','CodeLanguage','CodeContent','CodePre'))
    return withWidth(<x.Code code={code} language="tsx" filename="Action.tsx">
      <x.CodeHeader><x.CodeFilename/><x.CodeLanguage/></x.CodeHeader><x.CodeContent><x.CodePre/></x.CodeContent>
    </x.Code>)
  if (author==='serafimcloud' && slug==='user-message' && has('UserMessage'))
    return withWidth(<x.UserMessage message={{id:'q',role:'user',parts:[{type:'text',text:question}]}}/>)
  if (author==='shadcn' && slug==='message' && has('MessageGroup','Message','MessageContent','MessageHeader'))
    return withWidth(<x.MessageGroup>{[question,answer].map((text,i)=>
      <x.Message key={text} align={i?'start':'end'}>
        <x.MessageContent><x.MessageHeader>{i?'Library':'You'}</x.MessageHeader>{text}</x.MessageContent>
      </x.Message>
    )}</x.MessageGroup>)
  if (author==='framecn' && slug==='message-bubble' && has('MessageBubble'))
    return <x.MessageBubble state="visible" variant="outgoing">{question}</x.MessageBubble>
  if (author==='jakobhoeg' && slug==='chat-message-list' && has('ChatMessageList'))
    return withWidth(<x.ChatMessageList><p>{question}</p><p>{answer}</p></x.ChatMessageList>)
  if (author==='victor-teles' && slug==='thinking' && has('Thinking','ThinkingTrigger','ThinkingContent','ThinkingActivity'))
    return withWidth(<x.Thinking status="complete" defaultOpen>
      <x.ThinkingTrigger title="Import complete" summary="2 files"/>
      <x.ThinkingContent><x.ThinkingActivity type="progress">{tasks[0]}</x.ThinkingActivity></x.ThinkingContent>
    </x.Thinking>)
  return null
}
