import { describeReelLink, isReelLink } from '@/lib/reel-link'
import { Icon } from '@/components/ui/Icon'

export function ReelLinkCard({ href }: { href: string }) {
  const { host, label } = describeReelLink(href)
  return (
    <a className="reel-link-card" href={href} target="_blank" rel="noopener noreferrer">
      <span className="reel-link-icon">
        <Icon name="link" size={18} />
      </span>
      <span className="reel-link-copy">
        <b>
          {isReelLink(href) ? 'Reel' : 'Link'} from {host}
        </b>
        <small>{label}</small>
      </span>
      <Icon name="arrow" size={16} />
    </a>
  )
}
