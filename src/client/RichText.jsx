import React, { useMemo } from 'react';
import { parseRichText } from './richText.js';
import './richText.css';

function Inline({ content, go }) {
  return content.map((part, index) => {
    if (part.type === 'text') return <React.Fragment key={index}>{part.text}</React.Fragment>;
    if (part.type === 'link') {
      const onClick = part.href.startsWith('/pages/') ? go : undefined;
      return <a key={index} href={part.href} onClick={onClick}>{part.text}</a>;
    }
    const Tag = part.type;
    return <Tag key={index}>{part.text}</Tag>;
  });
}

export default function RichText({ text, go }) {
  const blocks = useMemo(() => parseRichText(text), [text]);
  return <div className="rich-text">{blocks.map((block, index) => {
    if (block.type === 'heading') {
      const Tag = `h${block.level}`;
      return <Tag key={index}><Inline go={go} content={block.content} /></Tag>;
    }
    if (block.type === 'list') {
      const Tag = block.ordered ? 'ol' : 'ul';
      return <Tag key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}><Inline go={go} content={item} /></li>)}</Tag>;
    }
    if (block.type === 'quote') return <blockquote key={index}>{block.lines.map((line, lineIndex) => <React.Fragment key={lineIndex}>{lineIndex > 0 && <br />}<Inline go={go} content={line} /></React.Fragment>)}</blockquote>;
    return <p key={index}><Inline go={go} content={block.content} /></p>;
  })}</div>;
}
