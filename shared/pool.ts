import { parseAbi } from 'viem'

export const abi = parseAbi([
  'function owner() view returns (address)',
  'function openRound(uint64 lock, uint64 close)',
  'function lockRound(uint256 id, uint128 price)',
  'function resolve(uint256 id, uint128 price)',
  'function cancelExpired(uint256 id)',
  'function commitPosition(uint256 id, bool up) payable',
  'function claimWinnings(uint256 id)',
  'event Opened(uint256 indexed id, uint64 start, uint64 lock, uint64 close)',
  'event PositionCommitted(uint256 indexed id, address indexed user, bool up, uint128 amount)',
  'event Locked(uint256 indexed id, uint128 price)',
  'event Closed(uint256 indexed id, uint128 price, bool cancelled)',
  'event Claimed(uint256 indexed id, address indexed user, uint256 amount)',
])
