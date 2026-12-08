// src/emails/AuctionEmail.tsx
//
// One simple, on-brand layout for every auction email: bid confirmation,
// outbid notice and winner notice.
import * as React from 'react';

type AuctionEmailProps = {
  preheader: string;
  heading: string;
  paragraphs: string[];
  highlightLabel?: string;
  highlightValue?: string;
  buttonLabel?: string;
  buttonUrl?: string;
  footnote?: string;
};

export function AuctionEmail({
  preheader,
  heading,
  paragraphs,
  highlightLabel,
  highlightValue,
  buttonLabel,
  buttonUrl,
  footnote,
}: AuctionEmailProps) {
  return (
    <html>
      <body
        style={{
          margin: 0,
          padding: 0,
          backgroundColor: '#f5f1ea',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
          color: '#1f2933',
        }}
      >
        <span style={{ display: 'none', maxHeight: 0, overflow: 'hidden' }}>{preheader}</span>
        <table width="100%" cellPadding={0} cellSpacing={0} style={{ padding: '28px 12px' }}>
          <tbody>
            <tr>
              <td align="center">
                <table
                  width="100%"
                  cellPadding={0}
                  cellSpacing={0}
                  style={{
                    maxWidth: 560,
                    backgroundColor: '#ffffff',
                    borderRadius: 14,
                    overflow: 'hidden',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                  }}
                >
                  <tbody>
                    <tr>
                      <td
                        style={{
                          backgroundColor: '#0f3d3e',
                          color: '#f7e7c1',
                          padding: '18px 28px',
                          fontSize: 13,
                          letterSpacing: '0.12em',
                          textTransform: 'uppercase',
                        }}
                      >
                        Travel with Shego · Baraawe Auction
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: '28px 28px 8px' }}>
                        <h1 style={{ margin: '0 0 16px', fontSize: 22, lineHeight: 1.3 }}>
                          {heading}
                        </h1>
                        {paragraphs.map((p, i) => (
                          <p key={i} style={{ margin: '0 0 14px', fontSize: 15, lineHeight: 1.6 }}>
                            {p}
                          </p>
                        ))}

                        {highlightValue && (
                          <table
                            width="100%"
                            cellPadding={0}
                            cellSpacing={0}
                            style={{
                              margin: '8px 0 18px',
                              backgroundColor: '#fbf6ea',
                              borderRadius: 10,
                            }}
                          >
                            <tbody>
                              <tr>
                                <td style={{ padding: '14px 18px' }}>
                                  {highlightLabel && (
                                    <div
                                      style={{
                                        fontSize: 12,
                                        color: '#7a6a45',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.08em',
                                      }}
                                    >
                                      {highlightLabel}
                                    </div>
                                  )}
                                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
                                    {highlightValue}
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        )}

                        {buttonUrl && buttonLabel && (
                          <p style={{ margin: '6px 0 22px' }}>
                            <a
                              href={buttonUrl}
                              style={{
                                display: 'inline-block',
                                backgroundColor: '#c8962e',
                                color: '#ffffff',
                                textDecoration: 'none',
                                fontWeight: 600,
                                padding: '12px 22px',
                                borderRadius: 999,
                              }}
                            >
                              {buttonLabel}
                            </a>
                          </p>
                        )}
                      </td>
                    </tr>
                    <tr>
                      <td
                        style={{
                          padding: '14px 28px 24px',
                          fontSize: 12,
                          lineHeight: 1.6,
                          color: '#6b7280',
                          borderTop: '1px solid #f0ebe0',
                        }}
                      >
                        {footnote ??
                          'Every pound raised goes towards the school and safe home for orphaned children in Baraawe.'}
                        {buttonUrl && (
                          <>
                            <br />
                            If the button doesn’t work, copy this link into your browser:{' '}
                            <span style={{ wordBreak: 'break-all' }}>{buttonUrl}</span>
                          </>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}
